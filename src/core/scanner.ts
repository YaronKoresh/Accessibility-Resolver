import { AR_CONFIG } from "../config";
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
}

export interface ScanReport {
  issues: AccessibilityIssue[];

  newIssues: AccessibilityIssue[];

  resolvedIssues: AccessibilityIssue[];

  autoFixedIssues: AccessibilityIssue[];

  totalIssues: number;

  autoFixedCount: number;

  unresolvedCount: number;

  bySeverity: Record<IssueSeverity, AccessibilityIssue[]>;

  byLevel: Record<WCAGLevel, AccessibilityIssue[]>;

  shadowDOMInfo?: ShadowDOMTraversalResult;

  ariaValidation?: ARIAValidationReport;

  unknownARIAAttributes?: UnknownARIAAttribute[];

  wcag22Results?: WCAG22CheckResult[];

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

const SEVERITY_COLORS: Record<IssueSeverity, string> = {
  Critical: "#c62828",
  Moderate: "#ef6c00",
  Minor: "#0277bd",
  Info: "#546e7a",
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

  constructor(options: ScannerOptions = {}) {
    this.options = { ...defaultOptions, ...options };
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
    const startTime: number = performance.now();
    const collected: AccessibilityIssue[] = [];

    const report: ScanReport = {
      issues: [],
      newIssues: [],
      resolvedIssues: [],
      autoFixedIssues: [],
      totalIssues: 0,
      autoFixedCount: 0,
      unresolvedCount: 0,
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
          "color: #6a1b9a",
        );
      }
    }

    report.ariaValidation = validateARIAReferences(
      root,
      this.options.includeShadowDOM,
    );

    this.collectARIAReferenceIssues(report.ariaValidation, collected);

    this.collectUnknownARIAAttributes(root, report, collected);

    report.wcag22Results = runWCAG22Checks(root, this.options.includeShadowDOM);
    if (this.options.autoFix) {
      autoFixWCAG22Results(report.wcag22Results, {
        includeAAA: this.options.autoFixAAA,
        targetSize: this.options.autoFixTargetSize,
      });
    }
    const wcag22Issues: Array<AccessibilityIssue> =
      convertToAccessibilityIssues(report.wcag22Results);

    for (const issue of wcag22Issues) {
      collected.push(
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

    if (this.options.logResults) {
      const summary: {
        total: number;
        passed: number;
        failed: number;
        targetSizeIssues: number;
        focusVisibleIssues: number;
        focusAppearanceIssues: number;
      } = getWCAG22Summary(report.wcag22Results);
      const fixed: number = report.wcag22Results.filter(
        (r: WCAG22CheckResult): boolean => !r.passed && r.isAutofixed === true,
      ).length;
      const open: number = summary.failed - fixed;
      console.log(
        `%c[WCAG 2.2] ${summary.total} element checks: ${summary.passed} passed, ${fixed} fixed, ${open} still failing`,
        open > 0 ? "color: #c62828" : "color: #2e7d32",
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

    const changes: {
      newIssues: AccessibilityIssue[];
      resolvedIssues: AccessibilityIssue[];
    } = compareIssues(this.hasScanned ? this.issues : [], collected);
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
    report.unresolvedCount = report.issues.filter(
      (i: AccessibilityIssue): boolean => !i.isAutofixed,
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

    if (this.options.logResults) {
      if (isRescan) {
        this.logChangeReport(report);
      } else {
        this.logReport(report);
      }
    }

    return report;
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
      "font-size:1.3em;font-weight:bold;color:#003973;padding:5px;background:#e3f2fd;border-bottom:2px solid #003973;",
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
      "font-weight:bold;color:green;",
      `font-weight:normal;color:${fixedTotal > 0 ? "green" : "grey"};`,
    );
    console.log(
      `%cStill Open: %c${openTotal}`,
      "font-weight:bold;color:red;",
      `font-weight:normal;color:${openTotal > 0 ? "red" : "green"};`,
    );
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
        "color:green;font-weight:bold;font-size:1.1em;",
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
        "font-weight:bold;color:#003973;",
      );
      return;
    }
    console.log(
      `%c[Rescan] Changes since the previous scan: ${newOpenCount} new open, ${newFixedCount} newly fixed, ${resolvedCount} resolved.`,
      "font-weight:bold;color:#003973;",
    );
    this.logReport(report);
  }

  private logAutoFixedGroup(issues: AccessibilityIssue[]): void {
    if (issues.length === 0) return;
    console.groupCollapsed(
      `%c Auto-Fixed: ${issues.length} `,
      "color:white;background-color:#2e7d32;padding:3px 7px;border-radius:3px;font-weight:bold;",
    );
    for (const issue of issues) {
      console.log(`%cFound: %c${issue.message}`, "font-weight:bold;", "");
      if (issue.element)
        console.log("%cElement:", "font-style:italic;", issue.element);
      if (issue.wcagGuideline)
        console.log(
          `%cWCAG: %c${issue.wcagGuideline} (${issue.wcagLevel})`,
          "font-style:italic;color:#311b92;",
          "",
        );
      if (issue.fix) {
        console.log(
          `%cFix: %c${issue.fix.description}`,
          "font-style:italic;color:#2e7d32;",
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
      collected.push(
        createIssue(
          isCollapsedPopupReference ? "Minor" : "Moderate",
          result.errorMessage || `Invalid ARIA reference: ${result.attribute}`,
          result.element,
          [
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
          `color:white;background-color:${SEVERITY_COLORS[severity]};padding:3px 7px;border-radius:3px;font-weight:bold;`,
        );

        for (const issue of issues) {
          console.log(`%cMessage: %c${issue.message}`, "font-weight:bold;", "");
          if (issue.element)
            console.log("%cElement:", "font-style:italic;", issue.element);
          if (issue.recommendation)
            console.log(
              `%cRecommendation: %c${issue.recommendation}`,
              "font-style:italic;color:#01579b;",
              "",
            );
          if (issue.wcagGuideline)
            console.log(
              `%cWCAG: %c${issue.wcagGuideline} (${issue.wcagLevel})`,
              "font-style:italic;color:#311b92;",
              "",
            );
          console.log("---");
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

    const scheduleRescan = (): void => {
      this.clearMutationDebounce();

      this.mutationDebounceTimeout = setTimeout(
        async (): Promise<void> => {
          this.mutationDebounceTimeout = null;
          console.warn(
            "%cDOM has changed. Re-running accessibility scan...",
            "color:orange;font-weight:bold;",
          );
          observer.disconnect();
          isScanning = true;
          let report: ScanReport;
          try {
            report = await this.runScan(root, true);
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
        Math.max(this.options.mutationDebounceMs, this.lastScanMs * 3),
      );
    };

    const observer: MutationObserver = new MutationObserver(scheduleRescan);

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
