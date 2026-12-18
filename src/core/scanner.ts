import { AR_CONFIG } from "../config";
import { waitForBackdropImages } from "../rules/backdrop";
import { type ContentCheckResult, runContentChecks } from "../rules/content";
import {
  type ConformanceTarget,
  describeBeyondTarget,
  describeConformanceTarget,
  getWCAGCriterion,
  isWithinConformanceTarget,
  resolveConformanceTarget,
  type WCAGVersion,
} from "../rules/criteria";
import { setFocusProbeEnabled } from "../rules/focus-probe";
import { trackClickListeners } from "../rules/interaction";
import { type KeyboardCheckResult, runKeyboardChecks } from "../rules/keyboard";
import { createMotionTracker, type MotionTracker } from "../rules/motion";
import {
  runStructureChecks,
  type StructureCheckResult,
} from "../rules/structure";
import { isHiddenFromAssistiveTechnology } from "../rules/visibility";
import {
  autoFixWCAG22Results,
  convertToAccessibilityIssues,
  getWCAG22Summary,
  runWCAG22Checks,
  type WCAG22CheckResult,
} from "../rules/wcag22";
import {
  type AccessibilityIssue,
  type AutoFixChange,
  type AutoFixRecord,
  captureElementFix,
  cloneAutoFixRecord,
  formatAutoFixChange,
  type IssueSeverity,
  revertElementChanges,
  splitStylePriority,
  type WCAGLevel,
} from "../utils";

import {
  autoFixARIAReference,
  autoFixUnknownARIAAttribute,
} from "./aria-autofix";
import {
  ARIA_ID_REFERENCE_ATTRIBUTES,
  type ARIAValidationReport,
  describeARIATarget,
  findUnknownARIAAttributes,
  type UnknownARIAAttribute,
  validateARIAReferences,
} from "./aria-validator";
import {
  getShadowRoot,
  setShadowDepthLimit,
  type ShadowDOMTraversalResult,
  traverseShadowDOM,
} from "./shadow-dom";

export interface ScannerOptions {
  includeShadowDOM?: boolean;

  autoFix?: boolean;

  autoFixAAA?: boolean;

  autoFixTargetSize?: boolean;

  logResults?: boolean;

  maxShadowDepth?: number;

  mutationDebounceMs?: number;

  conformanceTarget?: Partial<ConformanceTarget>;

  reportBeyondTarget?: boolean;

  probeFocus?: boolean;

  waitForMotion?: boolean;

  checkPage?: boolean;

  trackListeners?: boolean;
}

export interface ScanReport {
  issues: AccessibilityIssue[];

  newIssues: AccessibilityIssue[];

  resolvedIssues: AccessibilityIssue[];

  autoFixedIssues: AccessibilityIssue[];

  totalIssues: number;

  autoFixedCount: number;

  unresolvedCount: number;

  beyondTargetCount: number;

  conformanceTarget: ConformanceTarget;

  bySeverity: Record<IssueSeverity, AccessibilityIssue[]>;

  byLevel: Record<WCAGLevel, AccessibilityIssue[]>;

  shadowDOMInfo?: ShadowDOMTraversalResult;

  ariaValidation?: ARIAValidationReport;

  unknownARIAAttributes?: UnknownARIAAttribute[];

  wcag22Results?: WCAG22CheckResult[];

  keyboardResults?: KeyboardCheckResult[];

  contentResults?: ContentCheckResult[];

  structureResults?: StructureCheckResult[];

  duration: number;

  timestamp: number;
}

const defaultOptions: Required<ScannerOptions> = {
  includeShadowDOM: true,
  autoFix: true,
  autoFixAAA: true,
  autoFixTargetSize: true,
  logResults: true,
  maxShadowDepth: 10,
  mutationDebounceMs: AR_CONFIG.MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS,
  conformanceTarget: {},
  reportBeyondTarget: true,
  probeFocus: true,
  waitForMotion: true,
  checkPage: true,
  trackListeners: true,
};

const applyConformanceTarget = (
  issues: AccessibilityIssue[],
  target: ConformanceTarget,
  reportsBeyondTarget: boolean,
): AccessibilityIssue[] => {
  const kept: AccessibilityIssue[] = [];
  for (const issue of issues) {
    const version: WCAGVersion | undefined = getWCAGCriterion(
      issue.wcagGuideline,
    )?.introducedIn;
    if (version) issue.wcagVersion = version;
    if (isWithinConformanceTarget(issue.wcagGuideline, target)) {
      kept.push(issue);
      continue;
    }
    if (!reportsBeyondTarget) continue;
    issue.severity = "Info";
    issue.isBeyondTarget = true;
    issue.recommendation = [
      describeBeyondTarget(issue.wcagGuideline, target),
      issue.recommendation ?? "",
    ]
      .filter(Boolean)
      .join(" ");
    kept.push(issue);
  }
  return kept;
};

const MUTATION_OBSERVER_OPTIONS: MutationObserverInit = {
  attributes: true,
  childList: true,
  subtree: true,
  characterData: true,
  attributeFilter: [
    "style",
    "class",
    "alt",
    "href",
    "role",
    "tabindex",
    "aria-hidden",
    "aria-label",
    "aria-expanded",
    ...ARIA_ID_REFERENCE_ATTRIBUTES,
    "id",
    "for",
    "value",
    "src",
    "lang",
    "title",
  ],
};

const SEVERITY_ORDER: IssueSeverity[] = [
  "Critical",
  "Moderate",
  "Minor",
  "Info",
];

const REPORT_COLORS: {
  ok: string;
  info: string;
  warning: string;
  severe: string;
  critical: string;
  neutral: string;
} = {
  ok: "#2e7d32",
  info: "#1565c0",
  warning: "#f9a825",
  severe: "#ef6c00",
  critical: "#c62828",
  neutral: "#546e7a",
};

const SEVERITY_COLORS: Record<IssueSeverity, string> = {
  Critical: REPORT_COLORS.critical,
  Moderate: REPORT_COLORS.severe,
  Minor: REPORT_COLORS.warning,
  Info: REPORT_COLORS.info,
};

const getWorstOpenColor = (issues: AccessibilityIssue[]): string => {
  for (const severity of SEVERITY_ORDER) {
    const isOpen: boolean = issues.some(
      (issue: AccessibilityIssue): boolean =>
        issue.severity === severity &&
        !issue.isAutofixed &&
        issue.isBeyondTarget !== true,
    );
    if (isOpen) return SEVERITY_COLORS[severity];
  }
  return REPORT_COLORS.ok;
};

const MAX_RESCAN_BACKOFF_STEPS = 4 as const;
const USER_INPUT_EVENTS: ReadonlyArray<string> = ["pointerdown", "keydown"];
const RESCAN_MAX_WAIT_FACTOR = 2 as const;
const MOTION_SAMPLE_GAP_MS = 50 as const;
const MOTION_SETTLE_POLL_MS = 100 as const;
const MOTION_SETTLE_MAX_POLLS = 10 as const;
const MOTION_SAMPLE_LIMIT = 400 as const;
const BACKDROP_IMAGE_TIMEOUT_MS = 1500 as const;
const ELEMENT_DESCRIPTION_MAX_LENGTH = 240 as const;
const WCAG_PRINCIPLE_NAMES: Readonly<Record<string, string>> = {
  "1": "Perceivable",
  "2": "Operable",
  "3": "Understandable",
  "4": "Robust",
};
const HIDDEN_REFERENCE_NOTE =
  "The element is hidden from assistive technology right now, so this matters once it is shown." as const;

export const describeElement = (element: Element): string => {
  const tagName: string = element.tagName.toLowerCase();
  const attributes: string = Array.from(element.attributes)
    .map((attribute: Attr): string =>
      attribute.value === ""
        ? attribute.name
        : `${attribute.name}="${attribute.value}"`,
    )
    .join(" ");
  const description: string = attributes
    ? `<${tagName} ${attributes}>`
    : `<${tagName}>`;
  return description.length > ELEMENT_DESCRIPTION_MAX_LENGTH
    ? `${description.slice(0, ELEMENT_DESCRIPTION_MAX_LENGTH)}...`
    : description;
};

const groupSameIssues = (
  issues: AccessibilityIssue[],
): AccessibilityIssue[][] => {
  const buckets: Map<string, AccessibilityIssue[]> = new Map<
    string,
    AccessibilityIssue[]
  >();
  for (const issue of issues) {
    const key: string = [
      issue.wcagGuideline ?? "",
      issue.message,
      issue.recommendation ?? "",
    ].join("\n");
    const bucket: AccessibilityIssue[] | undefined = buckets.get(key);
    if (bucket) bucket.push(issue);
    else buckets.set(key, [issue]);
  }
  return [...buckets.values()].sort(
    (a: AccessibilityIssue[], b: AccessibilityIssue[]): number =>
      (a[0].wcagGuideline ?? "").localeCompare(
        b[0].wcagGuideline ?? "",
        undefined,
        { numeric: true },
      ),
  );
};

const logElements = (issue: AccessibilityIssue): void => {
  const elements: Element[] = [
    ...(issue.element ? [issue.element] : []),
    ...(issue.relatedElements ?? []),
  ];
  elements.forEach((element: Element, index: number): void => {
    console.log(
      elements.length > 1
        ? `%cElement ${index + 1} of ${elements.length}:`
        : "%cElement:",
      "font-style:italic;",
      element,
    );
  });
};

const hasRunningTransitions = (root: Element | Document): boolean => {
  const owner: Document | null =
    root instanceof Document ? root : root.ownerDocument;
  if (
    !owner ||
    typeof owner.getAnimations !== "function" ||
    typeof CSSTransition === "undefined"
  ) {
    return false;
  }
  return owner
    .getAnimations()
    .some(
      (animation: Animation): boolean =>
        animation instanceof CSSTransition && animation.playState === "running",
    );
};

const MOTION_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [tabindex]' as const;

const readTargetPositions = (root: Element | Document): string => {
  const offsetX: number = window.scrollX || 0;
  const offsetY: number = window.scrollY || 0;
  return Array.from(root.querySelectorAll(MOTION_SELECTOR))
    .slice(0, MOTION_SAMPLE_LIMIT)
    .map((element: Element): string => {
      const rect: DOMRect = element.getBoundingClientRect();
      return `${Math.round(rect.left + offsetX)},${Math.round(rect.top + offsetY)}`;
    })
    .join(";");
};

const hasLayout = (root: Element | Document): boolean => {
  const owner: Document | null =
    root instanceof Document ? root : root.ownerDocument;
  if (!owner?.documentElement) return false;
  const rect: DOMRect = owner.documentElement.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

const pause = (ms: number): Promise<void> =>
  new Promise<void>((resolve: () => void): void => {
    setTimeout(resolve, ms);
  });

const waitForMotionToSettle = async (
  root: Element | Document,
): Promise<void> => {
  if (!hasLayout(root)) return;
  for (let poll: number = 0; poll < MOTION_SETTLE_MAX_POLLS; poll++) {
    const before: string = readTargetPositions(root);
    await pause(MOTION_SAMPLE_GAP_MS);
    if (!hasRunningTransitions(root) && readTargetPositions(root) === before) {
      return;
    }
    await pause(MOTION_SETTLE_POLL_MS);
  }
};

let issuesLog: AccessibilityIssue[] = [];

const createIssue = (
  severity: IssueSeverity,
  message: string,
  element?: Element | null,
  recommendation?: string,
  wcagPrinciple?: string,
  wcagGuideline?: string,
  isAutofixed: boolean = false,
  wcagLevel: WCAGLevel = "A",
  fix?: AutoFixRecord,
): AccessibilityIssue => {
  return {
    severity,
    message,
    element,
    recommendation,
    wcagPrinciple,
    wcagGuideline,
    wcagLevel,
    isAutofixed,
    ...(fix ? { fix: cloneAutoFixRecord(fix) } : {}),
    timestamp: Date.now(),
  };
};

const cloneIssue = (issue: AccessibilityIssue): AccessibilityIssue => {
  return issue.fix
    ? { ...issue, fix: cloneAutoFixRecord(issue.fix) }
    : { ...issue };
};

const getIssueKey = (issue: AccessibilityIssue): string => {
  return JSON.stringify([issue.message, issue.wcagGuideline ?? ""]);
};

const compareIssues = (
  previous: AccessibilityIssue[],
  current: AccessibilityIssue[],
): {
  newIssues: AccessibilityIssue[];
  resolvedIssues: AccessibilityIssue[];
} => {
  const remaining: Map<
    Element | null,
    Map<string, AccessibilityIssue[]>
  > = new Map<Element | null, Map<string, AccessibilityIssue[]>>();

  for (const issue of previous) {
    const element: Element | null = issue.element ?? null;
    let byKey: Map<string, AccessibilityIssue[]> | undefined =
      remaining.get(element);
    if (!byKey) {
      byKey = new Map<string, AccessibilityIssue[]>();
      remaining.set(element, byKey);
    }
    const key: string = getIssueKey(issue);
    const matching: AccessibilityIssue[] | undefined = byKey.get(key);
    if (matching) {
      matching.push(issue);
    } else {
      byKey.set(key, [issue]);
    }
  }

  const newIssues: AccessibilityIssue[] = [];
  for (const issue of current) {
    const matching: AccessibilityIssue[] | undefined = remaining
      .get(issue.element ?? null)
      ?.get(getIssueKey(issue));
    if (matching && matching.length > 0) {
      matching.shift();
    } else {
      newIssues.push(issue);
    }
  }

  const resolvedIssues: AccessibilityIssue[] = [];
  for (const byKey of remaining.values()) {
    for (const matching of byKey.values()) {
      resolvedIssues.push(
        ...matching.filter(
          (issue: AccessibilityIssue): boolean => !issue.isAutofixed,
        ),
      );
    }
  }

  return { newIssues, resolvedIssues };
};

export const logIssue = (
  severity: IssueSeverity,
  message: string,
  element?: Element | null,
  recommendation?: string,
  wcagPrinciple?: string,
  wcagGuideline?: string,
  isAutofixed: boolean = false,
  wcagLevel: WCAGLevel = "A",
  fix?: AutoFixRecord,
): AccessibilityIssue => {
  const issue: AccessibilityIssue = createIssue(
    severity,
    message,
    element,
    recommendation,
    wcagPrinciple,
    wcagGuideline,
    isAutofixed,
    wcagLevel,
    fix,
  );

  issuesLog.push(issue);

  return issue;
};

export const setAttributeAndLog = (
  element: Element,
  attr: string,
  value: string,
  severity: IssueSeverity,
  message: string,
  recommendation: string,
  wcagPrinciple: string,
  wcagGuideline: string,
  wcagLevel: WCAGLevel = "A",
): number => {
  try {
    const captured: { result: void; changes: AutoFixChange[] } =
      captureElementFix(element, (): void => {
        element.setAttribute(attr, value);
      });
    logIssue(
      severity,
      message,
      element,
      recommendation,
      wcagPrinciple,
      wcagGuideline,
      true,
      wcagLevel,
      {
        description: `Set the ${attr} attribute.`,
        changes: captured.changes,
      },
    );
    return 1;
  } catch (e) {
    console.error("setAttribute Error:", element, attr, e);
    return 0;
  }
};

interface RequestedStyle {
  name: string;
  value: string;
  priority: string;
}

const toRequestedStyles = (styles: Record<string, string>): RequestedStyle[] =>
  Object.keys(styles).map((prop: string): RequestedStyle => {
    const name: string = prop.startsWith("--")
      ? prop
      : prop.replace(
          /[A-Z]/g,
          (char: string): string => `-${char.toLowerCase()}`,
        );
    return { name, ...splitStylePriority(styles[prop]) };
  });

const stylesAreInPlace = (
  element: HTMLElement,
  requested: RequestedStyle[],
): boolean => {
  const probe: HTMLElement = (element.ownerDocument ?? document).createElement(
    "span",
  );
  return requested.every((style: RequestedStyle): boolean => {
    probe.style.setProperty(style.name, style.value, style.priority);
    const expected: string = probe.style.getPropertyValue(style.name);
    return (
      expected !== "" &&
      element.style.getPropertyValue(style.name) === expected &&
      element.style.getPropertyPriority(style.name) === style.priority
    );
  });
};

export const applyStylesAndLog = (
  element: Element,
  styles: Record<string, string>,
  severity: IssueSeverity,
  message: string,
  recommendation: string,
  wcagPrinciple: string,
  wcagGuideline: string,
  wcagLevel: WCAGLevel = "A",
): number => {
  try {
    const htmlElement: HTMLElement = element as HTMLElement;
    const requested: RequestedStyle[] = toRequestedStyles(styles);
    const captured: { result: void; changes: AutoFixChange[] } =
      captureElementFix(element, (): void => {
        for (const style of requested) {
          htmlElement.style.setProperty(
            style.name,
            style.value,
            style.priority,
          );
        }
      });
    const applied: boolean = stylesAreInPlace(htmlElement, requested);
    if (!applied) {
      revertElementChanges(element, captured.changes);
    }
    logIssue(
      severity,
      message,
      element,
      recommendation,
      wcagPrinciple,
      wcagGuideline,
      applied,
      wcagLevel,
      applied
        ? {
            description: "Applied inline styles.",
            changes: captured.changes,
          }
        : undefined,
    );
    return applied ? 1 : 0;
  } catch (e) {
    console.error("applyStyles Error:", element, styles, e);
    return 0;
  }
};

export const clearIssues = (): void => {
  issuesLog = [];
};

export const getIssues = (): AccessibilityIssue[] => {
  return issuesLog.map(cloneIssue);
};

type ShadowAttachListener = (host: Element, shadowRoot: ShadowRoot) => void;

interface AttachShadowPatch {
  prototype: Element;
  original: Element["attachShadow"];
  patched: Element["attachShadow"];
}

const shadowAttachListeners: Set<ShadowAttachListener> =
  new Set<ShadowAttachListener>();
let attachShadowPatch: AttachShadowPatch | null = null;

const restoreAttachShadow = (): void => {
  if (
    attachShadowPatch &&
    attachShadowPatch.prototype.attachShadow === attachShadowPatch.patched
  ) {
    attachShadowPatch.prototype.attachShadow = attachShadowPatch.original;
  }
  attachShadowPatch = null;
};

const addShadowAttachListener = (listener: ShadowAttachListener): void => {
  shadowAttachListeners.add(listener);
  if (typeof Element === "undefined") return;
  const prototype: Element = Element.prototype;
  if (attachShadowPatch) {
    if (attachShadowPatch.prototype === prototype) return;
    restoreAttachShadow();
  }
  const original: Element["attachShadow"] | undefined = prototype.attachShadow;
  if (typeof original !== "function") return;
  const patched = function (this: Element, init: ShadowRootInit): ShadowRoot {
    const shadowRoot: ShadowRoot = original.call(this, init);
    if (init?.mode === "open") {
      for (const notify of [...shadowAttachListeners]) {
        try {
          notify(this, shadowRoot);
        } catch (e) {
          console.error("attachShadow listener Error:", e);
        }
      }
    }
    return shadowRoot;
  };
  prototype.attachShadow = patched;
  attachShadowPatch = { prototype, original, patched };
};

const removeShadowAttachListener = (listener: ShadowAttachListener): void => {
  shadowAttachListeners.delete(listener);
  if (shadowAttachListeners.size === 0) restoreAttachShadow();
};

const getShadowDepthWithin = (
  host: Element,
  root: Element | Document,
): number | null => {
  let depth: number = 1;
  let node: Node | null = host;
  while (node) {
    if (node === root) return depth;
    if (node.parentNode) {
      node = node.parentNode;
      continue;
    }
    const owner: Element | undefined = (node as Partial<ShadowRoot>).host;
    if (!owner || (node as ShadowRoot).mode !== "open") return null;
    depth++;
    node = owner;
  }
  return null;
};

const collectOpenShadowRoots = (
  root: Element | Document,
  maxDepth: number,
): ShadowRoot[] => {
  const roots: Set<ShadowRoot> = new Set<ShadowRoot>();
  const add = (element: Element, depth: number): void => {
    const shadowRoot: ShadowRoot | null = getShadowRoot(element);
    if (shadowRoot && depth + 1 <= maxDepth) {
      roots.add(shadowRoot);
    }
  };
  if (root instanceof Element) {
    add(root, 0);
  }
  traverseShadowDOM(root, {
    maxDepth,
    callback: (
      element: Element,
      _shadowRoot: ShadowRoot | null,
      depth: number,
    ): void => {
      add(element, depth);
    },
  });
  return [...roots];
};

export class AccessibilityScanner {
  private options: Required<ScannerOptions>;
  private mutationObserver: MutationObserver | null = null;
  private observedShadowRoots: ShadowRoot[] = [];
  private mutationDebounceTimeout: ReturnType<typeof setTimeout> | null = null;
  private shadowAttachListener: ShadowAttachListener | null = null;

  private issues: AccessibilityIssue[] = [];
  private hasScanned: boolean = false;
  private fixedHistory: AccessibilityIssue[] = [];
  private lastScanMs: number = 0;
  private quietRescans: number = 0;
  private requestRescan: (() => void) | null = null;
  private userInputListener: (() => void) | null = null;
  private motionTracker: MotionTracker = createMotionTracker({
    onMotion: (): void => {
      this.requestRescan?.();
    },
  });

  constructor(options: ScannerOptions = {}) {
    this.options = { ...defaultOptions, ...options };
    if (this.options.trackListeners) trackClickListeners();
  }

  getIssues(): AccessibilityIssue[] {
    return this.issues.map(cloneIssue);
  }

  async scan(root: Element | Document = document): Promise<ScanReport> {
    return this.runScan(root, false);
  }

  private async runScan(
    root: Element | Document,
    isRescan: boolean,
  ): Promise<ScanReport> {
    if (this.options.waitForMotion) await waitForMotionToSettle(root);
    setFocusProbeEnabled(this.options.probeFocus);
    setShadowDepthLimit(this.options.maxShadowDepth);
    const startTime: number = performance.now();
    const gathered: AccessibilityIssue[] = [];
    const target: ConformanceTarget = resolveConformanceTarget(
      this.options.conformanceTarget,
    );

    const report: ScanReport = {
      issues: [],
      newIssues: [],
      resolvedIssues: [],
      autoFixedIssues: [],
      totalIssues: 0,
      autoFixedCount: 0,
      unresolvedCount: 0,
      beyondTargetCount: 0,
      conformanceTarget: target,
      bySeverity: {
        Critical: [],
        Moderate: [],
        Minor: [],
        Info: [],
      },
      byLevel: {
        A: [],
        AA: [],
        AAA: [],
        User: [],
      },
      duration: 0,
      timestamp: Date.now(),
    };

    if (this.options.includeShadowDOM) {
      report.shadowDOMInfo = traverseShadowDOM(root, {
        maxDepth: this.options.maxShadowDepth,
      });

      if (
        report.shadowDOMInfo.shadowRootsCount > 0 &&
        this.options.logResults &&
        !isRescan
      ) {
        console.log(
          `%c[Shadow DOM] Found ${report.shadowDOMInfo.shadowRootsCount} shadow root(s), max depth: ${report.shadowDOMInfo.maxDepthReached}`,
          `color: ${REPORT_COLORS.info}`,
        );
      }
    }

    report.ariaValidation = validateARIAReferences(
      root,
      this.options.includeShadowDOM,
    );

    this.collectARIAReferenceIssues(report.ariaValidation, gathered);

    this.collectUnknownARIAAttributes(root, report, gathered);

    report.wcag22Results = await this.runTargetChecks(root);
    const targetResults: WCAG22CheckResult[] = report.wcag22Results.filter(
      (result: WCAG22CheckResult): boolean =>
        isWithinConformanceTarget(result.wcagGuideline, target),
    );
    if (this.options.autoFix) {
      autoFixWCAG22Results(targetResults, {
        includeAAA: this.options.autoFixAAA,
        targetSize: this.options.autoFixTargetSize,
      });
    }
    const wcag22Issues: Array<AccessibilityIssue> =
      convertToAccessibilityIssues(report.wcag22Results);

    for (const issue of wcag22Issues) {
      gathered.push(
        createIssue(
          issue.severity,
          issue.message,
          issue.element,
          issue.recommendation,
          issue.wcagPrinciple,
          issue.wcagGuideline,
          issue.isAutofixed,
          issue.wcagLevel,
          issue.fix,
        ),
      );
    }

    report.keyboardResults = runKeyboardChecks(
      root,
      this.options.includeShadowDOM,
    );
    report.contentResults = await this.runContentChecksWithImages(root);
    report.structureResults = this.runStructure(root);
    this.collectCheckIssues(
      [
        ...report.keyboardResults,
        ...report.contentResults,
        ...report.structureResults,
      ],
      gathered,
    );

    const collected: AccessibilityIssue[] = applyConformanceTarget(
      gathered,
      target,
      this.options.reportBeyondTarget,
    );

    const changes: {
      newIssues: AccessibilityIssue[];
      resolvedIssues: AccessibilityIssue[];
    } = compareIssues(this.hasScanned ? this.issues : [], collected);
    const isUnchangedRescan: boolean =
      isRescan &&
      changes.newIssues.length === 0 &&
      changes.resolvedIssues.length === 0;
    const isRepeatedQuietRescan: boolean =
      isUnchangedRescan && this.quietRescans > 0;
    const logsResults: boolean =
      this.options.logResults && !isRepeatedQuietRescan;

    if (logsResults && !isUnchangedRescan) {
      const summary: {
        total: number;
        passed: number;
        failed: number;
        targetSizeIssues: number;
        focusVisibleIssues: number;
        focusAppearanceIssues: number;
      } = getWCAG22Summary(targetResults);
      const fixed: number = targetResults.filter(
        (r: WCAG22CheckResult): boolean => !r.passed && r.isAutofixed === true,
      ).length;
      const open: number = summary.failed - fixed;
      console.log(
        `%c[${describeConformanceTarget(target)}] ${summary.total} focus and target size checks: ${summary.passed} passed, ${fixed} fixed, ${open} still failing`,
        `color: ${open > 0 ? REPORT_COLORS.severe : REPORT_COLORS.info}`,
      );

      if (summary.targetSizeIssues > 0) {
        console.log(
          `  - Target Size (2.5.8) issues: ${summary.targetSizeIssues}`,
        );
      }
      if (summary.focusVisibleIssues > 0) {
        console.log(
          `  - Focus Visible (2.4.7) issues: ${summary.focusVisibleIssues}`,
        );
      }
      if (summary.focusAppearanceIssues > 0) {
        console.log(
          `  - Focus Appearance (2.4.13) issues: ${summary.focusAppearanceIssues}`,
        );
      }
    }

    this.issues = collected;
    this.hasScanned = true;
    issuesLog = collected.map(cloneIssue);

    const reported: Map<AccessibilityIssue, AccessibilityIssue> = new Map<
      AccessibilityIssue,
      AccessibilityIssue
    >();
    for (const issue of collected) {
      reported.set(issue, cloneIssue(issue));
    }
    report.issues = [...reported.values()];
    report.newIssues = changes.newIssues.map(
      (issue: AccessibilityIssue): AccessibilityIssue =>
        reported.get(issue) ?? cloneIssue(issue),
    );
    report.resolvedIssues = changes.resolvedIssues.map(cloneIssue);
    report.totalIssues = report.issues.length;
    report.autoFixedIssues = report.issues.filter(
      (i: AccessibilityIssue): boolean => i.isAutofixed === true,
    );
    report.autoFixedCount = report.autoFixedIssues.length;
    report.beyondTargetCount = report.issues.filter(
      (i: AccessibilityIssue): boolean => i.isBeyondTarget === true,
    ).length;
    report.unresolvedCount = report.issues.filter(
      (i: AccessibilityIssue): boolean =>
        !i.isAutofixed && i.isBeyondTarget !== true,
    ).length;

    for (const issue of report.issues) {
      report.bySeverity[issue.severity].push(issue);
      if (issue.wcagLevel) {
        report.byLevel[issue.wcagLevel].push(issue);
      }
    }

    this.rememberFixes(report.autoFixedIssues);

    report.duration = performance.now() - startTime;
    this.lastScanMs = report.duration;

    if (logsResults) {
      if (isRescan) {
        this.logChangeReport(report);
      } else {
        this.logReport(report);
      }
    }

    return report;
  }

  private collectCheckIssues(
    results: KeyboardCheckResult[],
    gathered: AccessibilityIssue[],
  ): void {
    for (const result of results) {
      if (result.passed) continue;
      const issue: AccessibilityIssue = createIssue(
        result.severity,
        result.message,
        result.element,
        result.recommendation,
        WCAG_PRINCIPLE_NAMES[result.wcagGuideline.charAt(0)],
        result.wcagGuideline,
        false,
        result.wcagLevel,
      );
      if (result.relatedElements) {
        issue.relatedElements = result.relatedElements;
      }
      gathered.push(issue);
    }
  }

  private runStructure(root: Element | Document): StructureCheckResult[] {
    return [
      ...runStructureChecks(
        root,
        this.options.includeShadowDOM,
        this.options.checkPage,
      ),
      ...this.motionTracker.check(root),
    ];
  }

  private async runContentChecksWithImages(
    root: Element | Document,
  ): Promise<ContentCheckResult[]> {
    const results: ContentCheckResult[] = runContentChecks(
      root,
      this.options.includeShadowDOM,
    );
    return (await waitForBackdropImages(BACKDROP_IMAGE_TIMEOUT_MS))
      ? runContentChecks(root, this.options.includeShadowDOM)
      : results;
  }

  private async runTargetChecks(
    root: Element | Document,
  ): Promise<WCAG22CheckResult[]> {
    const results: WCAG22CheckResult[] = runWCAG22Checks(
      root,
      this.options.includeShadowDOM,
    );
    return (await waitForBackdropImages(BACKDROP_IMAGE_TIMEOUT_MS))
      ? runWCAG22Checks(root, this.options.includeShadowDOM)
      : results;
  }

  private rememberFixes(fixed: AccessibilityIssue[]): void {
    const kept: AccessibilityIssue[] = this.fixedHistory.filter(
      (old: AccessibilityIssue): boolean =>
        !old.element ||
        (old.element.isConnected !== false &&
          !fixed.some(
            (issue: AccessibilityIssue): boolean =>
              issue.element === old.element && issue.message === old.message,
          )),
    );
    this.fixedHistory = [...kept, ...fixed.map(cloneIssue)];
  }

  private logReport(report: ScanReport): void {
    console.log(
      "\n%c Accessibility Scan Report ",
      `font-size:1.3em;font-weight:bold;color:${REPORT_COLORS.info};padding:5px;background:#e3f2fd;border-bottom:2px solid ${REPORT_COLORS.info};`,
    );
    const fixedTotal: number = this.fixedHistory.length;
    const openTotal: number = report.unresolvedCount;
    console.log(
      `%cIssues Found: %c${fixedTotal + openTotal}`,
      "font-weight:bold;",
      "font-weight:normal;",
    );
    console.log(
      `%cAuto-Fixed: %c${fixedTotal}`,
      "font-weight:bold;",
      `font-weight:normal;color:${fixedTotal > 0 ? REPORT_COLORS.ok : REPORT_COLORS.neutral};`,
    );
    console.log(
      `%cStill Open: %c${openTotal}`,
      "font-weight:bold;",
      `font-weight:bold;color:${getWorstOpenColor(report.issues)};`,
    );
    if (report.beyondTargetCount > 0) {
      console.log(
        `%cBeyond ${describeConformanceTarget(report.conformanceTarget)}: %c${report.beyondTargetCount} (listed as Info, not counted as open, not auto-fixed)`,
        `font-weight:bold;color:${REPORT_COLORS.info};`,
        `font-weight:normal;color:${REPORT_COLORS.info};`,
      );
    }
    console.log(
      `%cScan Duration: %c${report.duration.toFixed(2)}ms`,
      "font-weight:bold;",
      "font-weight:normal;",
    );

    this.logIssueGroups(report.issues);
    this.logAutoFixedGroup(this.fixedHistory);

    if (openTotal === 0) {
      console.log(
        "%cNo open issues in the checks that ran. Other WCAG criteria are not checked.",
        `color:${REPORT_COLORS.ok};font-weight:bold;font-size:1.1em;`,
      );
    }
  }

  private logChangeReport(report: ScanReport): void {
    const newOpenCount: number = report.newIssues.filter(
      (issue: AccessibilityIssue): boolean => !issue.isAutofixed,
    ).length;
    const newFixedCount: number = report.newIssues.length - newOpenCount;
    const resolvedCount: number = report.resolvedIssues.length;
    if (newOpenCount === 0 && newFixedCount === 0 && resolvedCount === 0) {
      console.log(
        "%c[Rescan] No change since the previous scan. The report above is still current.",
        `font-weight:bold;color:${REPORT_COLORS.info};`,
      );
      return;
    }
    console.log(
      `%c[Rescan] Changes since the previous scan: ${newOpenCount} new open, ${newFixedCount} newly fixed, ${resolvedCount} resolved.`,
      `font-weight:bold;color:${REPORT_COLORS.info};`,
    );
    this.logReport(report);
  }

  private logAutoFixedGroup(issues: AccessibilityIssue[]): void {
    if (issues.length === 0) return;
    console.groupCollapsed(
      `%c Auto-Fixed: ${issues.length} `,
      `color:white;background-color:${REPORT_COLORS.ok};padding:3px 7px;border-radius:3px;font-weight:bold;`,
    );
    for (const issue of issues) {
      console.log(`%cFound: %c${issue.message}`, "font-weight:bold;", "");
      logElements(issue);
      if (issue.wcagGuideline)
        console.log(
          `%cWCAG: %c${issue.wcagGuideline} (${issue.wcagLevel})`,
          `font-style:italic;color:${REPORT_COLORS.neutral};`,
          "",
        );
      if (issue.fix) {
        console.log(
          `%cFix: %c${issue.fix.description}`,
          `font-style:italic;color:${REPORT_COLORS.ok};`,
          "",
        );
        if (issue.fix.changes.length === 0) {
          console.log("  (no change recorded on the element)");
        }
        for (const change of issue.fix.changes) {
          console.log(`  ${formatAutoFixChange(change)}`);
        }
      } else {
        console.log(
          "%cFix: %cno change record available",
          "font-style:italic;",
          "",
        );
      }
      console.log("---");
    }
    console.groupEnd();
  }

  private collectARIAReferenceIssues(
    validation: ARIAValidationReport,
    collected: AccessibilityIssue[],
  ): void {
    for (const result of validation.missingTargets) {
      const fix: AutoFixRecord | null = this.options.autoFix
        ? autoFixARIAReference(result)
        : null;
      const isCollapsedPopupReference: boolean =
        result.expanded === false &&
        (result.attribute === "aria-controls" ||
          result.attribute === "aria-activedescendant") &&
        result.missingIds.length > 0 &&
        result.unreachableIds.length === 0;
      const isHiddenReference: boolean =
        fix === null && isHiddenFromAssistiveTechnology(result.element);
      collected.push(
        createIssue(
          isCollapsedPopupReference || isHiddenReference ? "Minor" : "Moderate",
          result.errorMessage || `Invalid ARIA reference: ${result.attribute}`,
          result.element,
          [
            isHiddenReference ? HIDDEN_REFERENCE_NOTE : "",
            result.missingIds.length > 0
              ? `Ensure the element with id="${result.missingIds.join(", ")}" exists in the DOM.`
              : "",
            ...result.missingIds
              .filter((id: string): boolean =>
                Object.prototype.hasOwnProperty.call(result.suggestions, id),
              )
              .map((id: string): string => {
                const suggestion: Element = result.suggestions[id];
                return suggestion.id
                  ? `Did you mean ${describeARIATarget(suggestion)}? Reference id="${suggestion.id}" or give it id="${id}".`
                  : `Did you mean ${describeARIATarget(suggestion)}? Give it id="${id}".`;
              }),
            result.unreachableIds.length > 0
              ? `Move the element with id="${result.unreachableIds.join(", ")}" into the same shadow root, because ID references do not cross shadow boundaries.`
              : "",
          ]
            .filter(Boolean)
            .join(" "),
          "Robust",
          "4.1.2",
          fix !== null,
          "A",
          fix ?? undefined,
        ),
      );
    }
  }

  private collectUnknownARIAAttributes(
    root: Element | Document,
    report: ScanReport,
    collected: AccessibilityIssue[],
  ): void {
    report.unknownARIAAttributes = findUnknownARIAAttributes(
      root,
      this.options.includeShadowDOM,
    );

    for (const unknown of report.unknownARIAAttributes) {
      const fix: AutoFixRecord | null = this.options.autoFix
        ? autoFixUnknownARIAAttribute(unknown.element, unknown.attribute)
        : null;
      collected.push(
        createIssue(
          "Moderate",
          `Unknown ARIA attribute "${unknown.attribute}"`,
          unknown.element,
          "Replace it with a valid ARIA attribute name, because browsers and assistive technology ignore unknown ones.",
          "Robust",
          "4.1.2",
          fix !== null,
          "A",
          fix ?? undefined,
        ),
      );
    }
  }

  private logIssueGroups(allIssues: AccessibilityIssue[]): void {
    for (const severity of SEVERITY_ORDER) {
      const issues: Array<AccessibilityIssue> = allIssues.filter(
        (i: AccessibilityIssue): boolean =>
          i.severity === severity && !i.isAutofixed,
      );
      if (issues.length > 0) {
        console.groupCollapsed(
          `%c ${severity}: ${issues.length} `,
          `color:${severity === "Minor" ? "black" : "white"};background-color:${SEVERITY_COLORS[severity]};padding:3px 7px;border-radius:3px;font-weight:bold;`,
        );

        for (const bucket of groupSameIssues(issues)) {
          const first: AccessibilityIssue = bucket[0];
          const criterion: string = first.wcagGuideline
            ? `${first.wcagGuideline} (${first.wcagLevel}) · `
            : "";
          const count: string =
            bucket.length > 1 ? ` · ${bucket.length} places` : "";
          console.groupCollapsed(
            `%c${criterion}%c${first.message}%c${count}`,
            `font-weight:bold;color:${REPORT_COLORS.neutral};`,
            "font-weight:normal;",
            "font-weight:bold;",
          );
          if (first.recommendation)
            console.log(
              `%cRecommendation: %c${first.recommendation}`,
              `font-style:italic;color:${REPORT_COLORS.info};`,
              "",
            );
          for (const issue of bucket) logElements(issue);
          console.groupEnd();
        }

        console.groupEnd();
      }
    }
  }

  private clearMutationDebounce(): void {
    if (this.mutationDebounceTimeout) {
      clearTimeout(this.mutationDebounceTimeout);
      this.mutationDebounceTimeout = null;
    }
  }

  getObservedShadowRoots(): ShadowRoot[] {
    return [...this.observedShadowRoots];
  }

  private attachMutationObserver(
    observer: MutationObserver,
    root: Element | Document,
  ): void {
    const target: Node = root instanceof Document ? root.documentElement : root;
    observer.observe(target, MUTATION_OBSERVER_OPTIONS);
    this.observedShadowRoots = this.options.includeShadowDOM
      ? collectOpenShadowRoots(root, this.options.maxShadowDepth)
      : [];
    for (const shadowRoot of this.observedShadowRoots) {
      observer.observe(shadowRoot, MUTATION_OBSERVER_OPTIONS);
    }
  }

  private clearUserInputListener(): void {
    if (!this.userInputListener) return;
    for (const type of USER_INPUT_EVENTS) {
      window.removeEventListener(type, this.userInputListener, {
        capture: true,
      });
    }
    this.userInputListener = null;
  }

  private watchUserInput(listener: () => void): void {
    this.clearUserInputListener();
    if (typeof window.addEventListener !== "function") return;
    this.userInputListener = listener;
    for (const type of USER_INPUT_EVENTS) {
      window.addEventListener(type, listener, { capture: true, passive: true });
    }
  }

  private clearShadowAttachListener(): void {
    if (this.shadowAttachListener) {
      removeShadowAttachListener(this.shadowAttachListener);
      this.shadowAttachListener = null;
    }
  }

  setupMutationObserver(
    callback?: (report: ScanReport) => void,
    root: Element | Document = document,
  ): void {
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
    }
    this.clearMutationDebounce();
    this.clearShadowAttachListener();

    let isScanning: boolean = false;
    let pendingSince: number = 0;
    this.quietRescans = 0;

    const scheduleRescan = (): void => {
      const now: number = performance.now();
      if (this.mutationDebounceTimeout === null) pendingSince = now;
      this.clearMutationDebounce();

      const backoffSteps: number = Math.min(
        Math.max(this.quietRescans - 1, 0),
        MAX_RESCAN_BACKOFF_STEPS,
      );
      const settleMs: number =
        Math.max(this.options.mutationDebounceMs, this.lastScanMs * 3) *
        2 ** backoffSteps;
      const latestStart: number =
        pendingSince + settleMs * RESCAN_MAX_WAIT_FACTOR;

      this.mutationDebounceTimeout = setTimeout(
        async (): Promise<void> => {
          this.mutationDebounceTimeout = null;
          if (this.quietRescans === 0) {
            console.log(
              "%cDOM has changed. Re-running accessibility scan...",
              `color:${REPORT_COLORS.info};font-weight:bold;`,
            );
          }
          observer.disconnect();
          isScanning = true;
          let report: ScanReport;
          try {
            report = await this.runScan(root, true);
            this.quietRescans =
              report.newIssues.length === 0 &&
              report.resolvedIssues.length === 0
                ? this.quietRescans + 1
                : 0;
          } finally {
            isScanning = false;
            if (this.mutationObserver === observer) {
              this.attachMutationObserver(observer, root);
            }
          }
          if (callback) {
            callback(report);
          }
        },
        Math.max(0, Math.min(now + settleMs, latestStart) - now),
      );
    };

    const observer: MutationObserver = new MutationObserver(scheduleRescan);
    this.requestRescan = scheduleRescan;
    this.watchUserInput((): void => {
      if (this.quietRescans === 0) return;
      this.quietRescans = 0;
      if (this.mutationDebounceTimeout !== null) scheduleRescan();
    });

    this.mutationObserver = observer;
    this.attachMutationObserver(observer, root);

    if (this.options.includeShadowDOM) {
      const listener: ShadowAttachListener = (
        host: Element,
        shadowRoot: ShadowRoot,
      ): void => {
        if (this.mutationObserver !== observer) return;
        const depth: number | null = getShadowDepthWithin(host, root);
        if (depth === null || depth > this.options.maxShadowDepth) return;
        if (!isScanning && !this.observedShadowRoots.includes(shadowRoot)) {
          observer.observe(shadowRoot, MUTATION_OBSERVER_OPTIONS);
          this.observedShadowRoots.push(shadowRoot);
        }
        scheduleRescan();
      };
      this.shadowAttachListener = listener;
      addShadowAttachListener(listener);
    }
  }

  disconnectMutationObserver(): void {
    this.quietRescans = 0;
    this.requestRescan = null;
    this.clearUserInputListener();
    this.clearMutationDebounce();
    this.clearShadowAttachListener();
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
      this.mutationObserver = null;
    }
    this.observedShadowRoots = [];
  }
}

export const quickScan = async (
  options: ScannerOptions = {},
): Promise<ScanReport> => {
  const scanner: AccessibilityScanner = new AccessibilityScanner(options);
  return scanner.scan();
};

export const exportIssues = (): AccessibilityIssue[] => {
  return getIssues();
};

export type { AccessibilityIssue, IssueSeverity, WCAGLevel };
