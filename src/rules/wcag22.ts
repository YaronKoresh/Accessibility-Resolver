import { AR_CONFIG } from "../config";
import { querySelectorAllWithShadow } from "../core/shadow-dom";
import {
  type AccessibilityIssue,
  type AutoFixChange,
  type AutoFixRecord,
  blendColors,
  captureElementFix,
  cloneAutoFixRecord,
  getContrastRatioBetweenColors,
  getEffectiveBackgroundColorOfElement,
  parseCssColorString,
  revertElementChanges,
  type RGBAColor,
} from "../utils";

import {
  type FocusedStyle,
  type FocusIndicatorState,
  getFocusedStyle,
  getFocusIndicatorState,
  withStyleCache,
} from "./focus-style";

export interface TargetSizeMeasurements {
  width: number;
  height: number;
  minRequired: number;
  area: number;
  isCircular: boolean;
  spacing?: number;
}

export interface FocusAppearanceMeasurements {
  outlineWidth: number;
  outlineOffset: number;
  contrastRatio: number;
  focusIndicatorArea: number;
  perimeter: number;
  meetsMinArea: boolean;
  meetsContrast: boolean;
}

export interface WCAG22CheckResult {
  passed: boolean;

  element: Element;

  criterion: string;

  wcagGuideline: string;

  wcagLevel: "AA" | "AAA";

  message: string;

  recommendation?: string;

  measurements?: TargetSizeMeasurements | FocusAppearanceMeasurements;

  isAutofixed?: boolean;

  fix?: AutoFixRecord;
}

export interface TargetSizeCheckResult extends Omit<
  WCAG22CheckResult,
  "measurements"
> {
  measurements?: TargetSizeMeasurements;
}

export interface FocusAppearanceCheckResult extends Omit<
  WCAG22CheckResult,
  "measurements"
> {
  measurements?: FocusAppearanceMeasurements;
}

export const checkTargetSize = (element: Element): TargetSizeCheckResult => {
  const minSize = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const rect: DOMRect = element.getBoundingClientRect();
  const computedStyle: CSSStyleDeclaration = window.getComputedStyle(element);

  const width: number = rect.width;
  const height: number = rect.height;
  const area: number = width * height;

  const borderRadius: string = computedStyle.borderRadius;
  const isCircular: boolean =
    borderRadius === "50%" ||
    parseFloat(borderRadius) >= Math.min(width, height) / 2;

  const meetsWidth: boolean = width >= minSize;
  const meetsHeight: boolean = height >= minSize;
  const passesSize: boolean = meetsWidth && meetsHeight;

  const { spacing, clearsNeighbours } = passesSize
    ? { spacing: minSize, clearsNeighbours: true }
    : measureTargetSpacing(element);

  const hasAdequateSpacing: boolean = !passesSize && clearsNeighbours;

  const isInline: boolean = isInlineTarget(element);

  const passed: boolean = passesSize || hasAdequateSpacing || isInline;

  return {
    passed,
    element,
    criterion: "Target Size (Minimum)",
    wcagGuideline: "2.5.8",
    wcagLevel: "AA",
    message: passed
      ? `Target size meets WCAG 2.2 requirements (${width.toFixed(1)}x${height.toFixed(1)}px)`
      : `Target size (${width.toFixed(1)}x${height.toFixed(1)}px) is smaller than the required ${minSize}x${minSize}px`,
    recommendation: passed
      ? undefined
      : `Increase the target size to at least ${minSize}x${minSize} CSS pixels, or ensure adequate spacing around the target.`,
    measurements: {
      width,
      height,
      minRequired: minSize,
      area,
      isCircular,
      spacing,
    },
  };
};

const TARGET_NEIGHBOUR_SELECTOR =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [tabindex]:not([tabindex="-1"])' as const;

interface TargetSpacing {
  spacing: number;
  clearsNeighbours: boolean;
}

const distanceToRect = (x: number, y: number, rect: DOMRect): number =>
  Math.hypot(
    Math.max(rect.left - x, 0, x - rect.right),
    Math.max(rect.top - y, 0, y - rect.bottom),
  );

const measureTargetSpacing = (element: Element): TargetSpacing => {
  const minSize: number = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const radius: number = minSize / 2;
  const rect: DOMRect = element.getBoundingClientRect();
  const centerX: number = rect.left + rect.width / 2;
  const centerY: number = rect.top + rect.height / 2;
  let minSpacing: number = Infinity;
  let clearsNeighbours: boolean = true;

  const root: Node = element.getRootNode?.() ?? document;
  const scope: ParentNode =
    typeof (root as ParentNode).querySelectorAll === "function"
      ? (root as ParentNode)
      : document;

  let neighbours: Element[] | undefined =
    scanCacheDepth > 0 ? neighbourCache.get(scope) : undefined;
  if (!neighbours) {
    neighbours = Array.from(scope.querySelectorAll(TARGET_NEIGHBOUR_SELECTOR));
    if (scanCacheDepth > 0) neighbourCache.set(scope, neighbours);
  }
  for (const sibling of neighbours) {
    if (sibling === element) continue;
    if (sibling.contains(element) || element.contains(sibling)) continue;
    if (!isElementRendered(sibling)) continue;

    const siblingRect: DOMRect = sibling.getBoundingClientRect();

    const horizontalGap: number = Math.max(
      siblingRect.left - rect.right,
      rect.left - siblingRect.right,
      0,
    );
    const verticalGap: number = Math.max(
      siblingRect.top - rect.bottom,
      rect.top - siblingRect.bottom,
      0,
    );

    minSpacing = Math.min(minSpacing, Math.hypot(horizontalGap, verticalGap));

    if (distanceToRect(centerX, centerY, siblingRect) < radius) {
      clearsNeighbours = false;
      continue;
    }

    const siblingIsUndersized: boolean =
      siblingRect.width < minSize || siblingRect.height < minSize;
    if (siblingIsUndersized) {
      const siblingCenterX: number = siblingRect.left + siblingRect.width / 2;
      const siblingCenterY: number = siblingRect.top + siblingRect.height / 2;
      if (
        Math.hypot(siblingCenterX - centerX, siblingCenterY - centerY) < minSize
      ) {
        clearsNeighbours = false;
      }
    }
  }

  return {
    spacing: minSpacing === Infinity ? minSize : minSpacing,
    clearsNeighbours,
  };
};

const INLINE_DISPLAYS: ReadonlySet<string> = new Set<string>([
  "inline",
  "inline-block",
]);

const isInlineLevel = (element: Element): boolean =>
  INLINE_DISPLAYS.has(window.getComputedStyle(element).display);

const isSentenceText = (node: Node | null): boolean => {
  if (!node) return false;
  if (node.nodeType === 3) {
    return /[\p{L}\p{N}]/u.test(node.textContent ?? "");
  }
  if (node.nodeType !== 1) return false;
  const element: Element = node as Element;
  if (!isInlineLevel(element)) return false;
  if (
    element.matches(TARGET_NEIGHBOUR_SELECTOR) ||
    element.querySelector(TARGET_NEIGHBOUR_SELECTOR)
  ) {
    return false;
  }
  return /[\p{L}\p{N}]/u.test(element.textContent ?? "");
};

const isBlankText = (node: Node): boolean =>
  node.nodeType === 3 && !(node.textContent ?? "").trim();

const adjacentSentenceText = (
  node: Node,
  direction: "previousSibling" | "nextSibling",
): boolean => {
  let sibling: Node | null = node[direction];
  while (sibling && isBlankText(sibling)) sibling = sibling[direction];
  if (!sibling || (sibling as Element).tagName === "BR") return false;
  return isSentenceText(sibling);
};

const isInlineTarget = (element: Element): boolean => {
  if (!isInlineLevel(element)) return false;

  let node: Element | null = element;
  while (node) {
    if (
      adjacentSentenceText(node, "previousSibling") ||
      adjacentSentenceText(node, "nextSibling")
    ) {
      return true;
    }
    const parent: Element | null = node.parentElement;
    if (!parent || !isInlineLevel(parent)) return false;
    node = parent;
  }

  return false;
};

const cssLengthToPx = (value: string, element: Element): number => {
  const amount: number = parseFloat(value);
  if (!Number.isFinite(amount)) return 0;
  const unit: string = value.trim().replace(/^[+-]?[\d.]+(?:e[+-]?\d+)?/i, "");
  if (unit === "em") {
    return (
      amount * (parseFloat(window.getComputedStyle(element).fontSize) || 16)
    );
  }
  if (unit === "rem") {
    const rootElement: Element | null = element.ownerDocument?.documentElement;
    const rootSize: number = rootElement
      ? parseFloat(window.getComputedStyle(rootElement).fontSize)
      : NaN;
    return amount * (rootSize || 16);
  }
  if (unit === "pt") return (amount * 4) / 3;
  return amount;
};

export const checkFocusAppearance = (
  element: Element,
): FocusAppearanceCheckResult => {
  const focusedStyle: FocusedStyle = getFocusedStyle(element);
  const rect: DOMRect = element.getBoundingClientRect();

  const outlineWidth: number = cssLengthToPx(
    focusedStyle.outlineWidth,
    element,
  );
  const outlineOffset: number = cssLengthToPx(
    focusedStyle.outlineOffset,
    element,
  );
  const outlineStyle: string = focusedStyle.outlineStyle;
  const outlineColor: string = focusedStyle.outlineColor;

  const perimeter: number = 2 * (rect.width + rect.height);
  const minThickness = AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX;
  const minArea: number = perimeter * minThickness;

  const focusIndicatorArea: number =
    outlineWidth > 0 ? perimeter * outlineWidth : 0;

  let contrastRatio: number = 0;
  if (outlineColor && outlineColor !== "transparent") {
    const bgColor: RGBAColor = getEffectiveBackgroundColorOfElement(element);
    const outlineRgba: RGBAColor = blendColors(
      parseCssColorString(outlineColor),
      bgColor,
    );
    contrastRatio = getContrastRatioBetweenColors(outlineRgba, bgColor);
  }

  const boxShadow: string = focusedStyle.boxShadow;
  const hasBoxShadowIndicator: boolean =
    Boolean(boxShadow) && !/(?:^|\s)none$/i.test(boxShadow.trim());

  const meetsMinArea: boolean =
    focusIndicatorArea >= minArea ||
    outlineWidth >= minThickness ||
    hasBoxShadowIndicator;

  const meetsContrast: boolean =
    contrastRatio >= AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST;

  const hasFocusIndicator: boolean =
    (outlineStyle !== "none" && outlineWidth > 0) || hasBoxShadowIndicator;

  const passed: boolean = hasFocusIndicator && meetsMinArea && meetsContrast;

  return {
    passed,
    element,
    criterion: "Focus Appearance",
    wcagGuideline: "2.4.13",
    wcagLevel: "AAA",
    message: passed
      ? "Focus indicator meets WCAG 2.2 requirements"
      : hasFocusIndicator
        ? `Focus indicator may not meet WCAG 2.2 requirements (contrast: ${contrastRatio.toFixed(2)}:1, outline: ${outlineWidth}px)`
        : "No visible focus indicator detected",
    recommendation: passed
      ? undefined
      : !hasFocusIndicator
        ? "Add a visible focus indicator using outline or box-shadow. The indicator should be at least 2px thick with 3:1 contrast."
        : !meetsContrast
          ? `Increase focus indicator contrast to at least 3:1 (current: ${contrastRatio.toFixed(2)}:1)`
          : "Increase focus indicator thickness to at least 2 CSS pixels.",
    measurements: {
      outlineWidth,
      outlineOffset,
      contrastRatio,
      focusIndicatorArea,
      perimeter,
      meetsMinArea,
      meetsContrast,
    },
  };
};

export const checkFocusVisible = (element: Element): WCAG22CheckResult => {
  const state: FocusIndicatorState = getFocusIndicatorState(element);
  const passed: boolean = !state.outlineSuppressed || state.hasReplacement;

  return {
    passed,
    element,
    criterion: "Focus Visible",
    wcagGuideline: "2.4.7",
    wcagLevel: "AA",
    message: passed
      ? state.outlineSuppressed
        ? "Focus outline is removed, but a :focus or :focus-visible rule adds another indicator"
        : "Focus indicator is not removed by the page styles"
      : "Focus indicator is removed: the outline is suppressed and no :focus or :focus-visible rule adds another indicator",
    recommendation: passed
      ? undefined
      : "Remove the outline suppression, or add a :focus-visible rule with a visible outline, box-shadow, border, background or text-decoration change.",
  };
};

const FOCUS_FIX_STYLE_ID = "ar-focus-appearance-fix" as const;
const FOCUS_FIX_ATTRIBUTE = "data-ar-focus-fix" as const;
const FOCUS_VARIANT_DEFAULT = "true" as const;
const FOCUS_VARIANT_LIGHT = "light" as const;
const FOCUS_VARIANT_DARK = "dark" as const;

const FOCUS_VARIANT_COLORS: ReadonlyArray<[string, string]> = [
  [FOCUS_VARIANT_DEFAULT, "#0056b3"],
  [FOCUS_VARIANT_LIGHT, "#ffffff"],
  [FOCUS_VARIANT_DARK, "#000000"],
];

const pickFocusVariant = (element: Element): string => {
  const background: RGBAColor = getEffectiveBackgroundColorOfElement(element);
  let best: string = FOCUS_VARIANT_DEFAULT;
  let bestRatio: number = 0;
  for (const [variant, color] of FOCUS_VARIANT_COLORS) {
    const ratio: number = getContrastRatioBetweenColors(
      parseCssColorString(color),
      background,
    );
    if (ratio >= AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST) return variant;
    if (ratio > bestRatio) {
      best = variant;
      bestRatio = ratio;
    }
  }
  return best;
};
const SHADOW_ROOT_NODE_TYPE = 11 as const;

const applyTargetSizeFix = (element: Element): AutoFixChange[] | null => {
  const captured: { result: boolean; changes: AutoFixChange[] } =
    captureElementFix(element, (): boolean => autoFixTargetSize(element));
  if (!captured.result) return null;
  if (!checkTargetSize(element).passed) {
    revertElementChanges(element, captured.changes);
    return null;
  }
  return captured.changes;
};

interface FocusFixScope {
  root: ParentNode;
  styleParent: ParentNode;
  inShadowRoot: boolean;
}

interface FocusFixApplication {
  scope: FocusFixScope;
  changes: AutoFixChange[];
  addedStyle: Element | null;
}

const getFocusFixScope = (element: Element): FocusFixScope => {
  const ownerDocument: Document = element.ownerDocument ?? document;
  const rootNode: Node = element.getRootNode?.() ?? ownerDocument;
  const inShadowRoot: boolean =
    rootNode.nodeType === SHADOW_ROOT_NODE_TYPE && "host" in rootNode;
  if (inShadowRoot) {
    return {
      root: rootNode as ShadowRoot,
      styleParent: rootNode as ShadowRoot,
      inShadowRoot,
    };
  }
  return {
    root: ownerDocument,
    styleParent: ownerDocument.head ?? ownerDocument.documentElement,
    inShadowRoot,
  };
};

const findFocusFixStyle = (scope: FocusFixScope): Element | null =>
  scope.root.querySelector(`#${FOCUS_FIX_STYLE_ID}`);

const ensureFocusFixStyle = (
  element: Element,
  scope: FocusFixScope,
): Element | null => {
  if (findFocusFixStyle(scope)) return null;
  const style: HTMLStyleElement = (
    element.ownerDocument ?? document
  ).createElement("style");
  style.id = FOCUS_FIX_STYLE_ID;
  style.textContent = `
        [${FOCUS_FIX_ATTRIBUTE}]:focus-visible {
          outline: 3px solid #0056b3 !important;
          outline-offset: 2px !important;
          box-shadow: 0 0 0 4px rgba(0, 86, 179, 0.25) !important;
        }
        [${FOCUS_FIX_ATTRIBUTE}="${FOCUS_VARIANT_LIGHT}"]:focus-visible {
          outline-color: #ffffff !important;
          box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.35) !important;
        }
        [${FOCUS_FIX_ATTRIBUTE}="${FOCUS_VARIANT_DARK}"]:focus-visible {
          outline-color: #000000 !important;
          box-shadow: 0 0 0 4px rgba(0, 0, 0, 0.35) !important;
        }
      `;
  scope.styleParent.appendChild(style);
  return style;
};

const applyFocusAppearanceFix = (
  element: Element,
): FocusFixApplication | null => {
  try {
    const scope: FocusFixScope = getFocusFixScope(element);
    const captured: { result: Element | null; changes: AutoFixChange[] } =
      captureElementFix(element, (): Element | null => {
        element.setAttribute(FOCUS_FIX_ATTRIBUTE, pickFocusVariant(element));
        return ensureFocusFixStyle(element, scope);
      });
    return { scope, changes: captured.changes, addedStyle: captured.result };
  } catch {
    return null;
  }
};

export const autoFixTargetSize = (element: Element): boolean => {
  const checkResult: TargetSizeCheckResult = checkTargetSize(element);

  if (checkResult.passed) return false;

  const htmlElement: HTMLElement = element as HTMLElement;
  const minSize = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const measurements: TargetSizeMeasurements = checkResult.measurements;

  if (!measurements) return false;

  try {
    if (window.getComputedStyle(htmlElement).display === "inline") {
      htmlElement.style.display = "inline-block";
    }
    if (measurements.width < minSize) {
      htmlElement.style.minWidth = `${minSize}px`;
    }
    if (measurements.height < minSize) {
      htmlElement.style.minHeight = `${minSize}px`;
    }
    return true;
  } catch {
    return false;
  }
};

export const autoFixFocusAppearance = (element: Element): boolean => {
  return applyFocusAppearanceFix(element) !== null;
};

export interface WCAG22AutoFixOptions {
  includeAAA?: boolean;

  targetSize?: boolean;
}

const verifyFocusFix = (result: WCAG22CheckResult): boolean => {
  if (result.wcagGuideline === "2.4.7") {
    return checkFocusVisible(result.element).passed;
  }
  if (result.wcagGuideline === "2.4.13") {
    return checkFocusAppearance(result.element).passed;
  }
  return false;
};

const settleFocusFixes = (
  results: WCAG22CheckResult[],
  applied: Map<Element, FocusFixApplication>,
): void => {
  const verified: Map<Element, WCAG22CheckResult[]> = new Map<
    Element,
    WCAG22CheckResult[]
  >();
  for (const result of results) {
    if (result.passed || result.isAutofixed) continue;
    if (!applied.has(result.element) || !verifyFocusFix(result)) continue;
    const forElement: WCAG22CheckResult[] = verified.get(result.element) ?? [];
    forElement.push(result);
    verified.set(result.element, forElement);
  }

  const addedStyles: Map<ParentNode, FocusFixApplication> = new Map<
    ParentNode,
    FocusFixApplication
  >();
  for (const [element, application] of applied) {
    if (application.addedStyle) {
      addedStyles.set(application.scope.root, application);
    }
    if (!verified.has(element)) {
      revertElementChanges(element, application.changes);
    }
  }

  const styleRecorded: Set<ParentNode> = new Set<ParentNode>();
  for (const [element, fixedResults] of verified) {
    const application: FocusFixApplication = applied.get(
      element,
    ) as FocusFixApplication;
    const root: ParentNode = application.scope.root;
    const changes: AutoFixChange[] = [...application.changes];
    if (addedStyles.has(root) && !styleRecorded.has(root)) {
      styleRecorded.add(root);
      changes.push({
        kind: "other",
        name: `style#${FOCUS_FIX_STYLE_ID}`,
        before: null,
        after: application.scope.inShadowRoot
          ? "added to the shadow root of the element"
          : "added to document head",
      });
    }
    for (const result of fixedResults) {
      result.isAutofixed = true;
      result.fix = cloneAutoFixRecord({
        description:
          "Marked the element so the injected :focus-visible rule gives it a visible focus indicator.",
        changes,
      });
    }
  }

  for (const [root, application] of addedStyles) {
    if (!styleRecorded.has(root)) {
      application.addedStyle?.remove();
    }
  }
};

const applyWCAG22Fixes = (
  results: WCAG22CheckResult[],
  options: WCAG22AutoFixOptions,
): WCAG22CheckResult[] => {
  const includeAAA: boolean = options.includeAAA ?? true;
  const targetSize: boolean = options.targetSize ?? true;
  const isOpen = (result: WCAG22CheckResult): boolean =>
    !result.passed && !result.isAutofixed;

  const applied: Map<Element, FocusFixApplication> = new Map<
    Element,
    FocusFixApplication
  >();
  for (const result of results) {
    if (!isOpen(result) || applied.has(result.element)) continue;
    const wantsFocusFix: boolean =
      result.wcagGuideline === "2.4.7" ||
      (result.wcagGuideline === "2.4.13" && includeAAA);
    if (!wantsFocusFix) continue;
    const application: FocusFixApplication | null = applyFocusAppearanceFix(
      result.element,
    );
    if (application) {
      applied.set(result.element, application);
    }
  }
  settleFocusFixes(results, applied);

  if (targetSize) {
    for (const result of results) {
      if (!isOpen(result) || result.wcagGuideline !== "2.5.8") continue;
      const sizeChanges: AutoFixChange[] | null = applyTargetSizeFix(
        result.element,
      );
      if (sizeChanges) {
        result.isAutofixed = true;
        result.fix = {
          description: `Set inline styles so the target measures at least ${AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX}px in each direction.`,
          changes: sizeChanges,
        };
      }
    }
  }

  return results;
};

let scanCacheDepth: number = 0;
let renderedCache: WeakMap<Element, boolean> = new WeakMap<Element, boolean>();
let neighbourCache: WeakMap<ParentNode, Element[]> = new WeakMap<
  ParentNode,
  Element[]
>();

const withScanCache = <T>(run: () => T): T => {
  if (scanCacheDepth === 0) {
    renderedCache = new WeakMap<Element, boolean>();
    neighbourCache = new WeakMap<ParentNode, Element[]>();
  }
  scanCacheDepth += 1;
  try {
    return run();
  } finally {
    scanCacheDepth -= 1;
    if (scanCacheDepth === 0) {
      renderedCache = new WeakMap<Element, boolean>();
      neighbourCache = new WeakMap<ParentNode, Element[]>();
    }
  }
};

const isElementRendered = (element: Element): boolean => {
  if (scanCacheDepth > 0) {
    const known: boolean | undefined = renderedCache.get(element);
    if (known !== undefined) return known;
    const rendered: boolean = computeElementRendered(element);
    renderedCache.set(element, rendered);
    return rendered;
  }
  return computeElementRendered(element);
};

const computeElementRendered = (element: Element): boolean => {
  const ownStyle: CSSStyleDeclaration = window.getComputedStyle(element);
  if (ownStyle.visibility === "hidden" || ownStyle.visibility === "collapse") {
    return false;
  }

  let node: Element | null = element;
  while (node) {
    if (window.getComputedStyle(node).display === "none") {
      return false;
    }

    if (node.parentElement) {
      node = node.parentElement;
    } else {
      const rootNode: Node = node.getRootNode();
      node =
        typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot
          ? rootNode.host
          : null;
    }
  }

  return true;
};

const collectWCAG22Results = (
  root: Element | Document,
  includeShadowDOM: boolean,
): WCAG22CheckResult[] => {
  const results: WCAG22CheckResult[] = [];

  const interactiveSelector =
    'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [tabindex]:not([tabindex="-1"])' as const;

  const elements: Array<Element> = includeShadowDOM
    ? querySelectorAllWithShadow(interactiveSelector, root)
    : Array.from(
        (root instanceof Document ? root : root).querySelectorAll(
          interactiveSelector,
        ),
      );

  for (const element of elements) {
    if (!isElementRendered(element)) {
      continue;
    }

    results.push(checkTargetSize(element));

    results.push(checkFocusVisible(element));

    results.push(checkFocusAppearance(element));
  }

  return results;
};

export const getWCAG22Summary = (
  results: WCAG22CheckResult[],
): {
  total: number;
  passed: number;
  failed: number;
  targetSizeIssues: number;
  focusVisibleIssues: number;
  focusAppearanceIssues: number;
} => {
  const targetSizeResults: Array<WCAG22CheckResult> = results.filter(
    (r: WCAG22CheckResult): boolean => r.wcagGuideline === "2.5.8",
  );
  const focusAppearanceResults: Array<WCAG22CheckResult> = results.filter(
    (r: WCAG22CheckResult): boolean => r.wcagGuideline === "2.4.13",
  );

  return {
    total: results.length,
    passed: results.filter((r: WCAG22CheckResult): boolean => r.passed).length,
    failed: results.filter((r: WCAG22CheckResult): boolean => !r.passed).length,
    targetSizeIssues: targetSizeResults.filter(
      (r: WCAG22CheckResult): boolean => !r.passed,
    ).length,
    focusVisibleIssues: results.filter(
      (r: WCAG22CheckResult): boolean =>
        r.wcagGuideline === "2.4.7" && !r.passed,
    ).length,
    focusAppearanceIssues: focusAppearanceResults.filter(
      (r: WCAG22CheckResult): boolean => !r.passed,
    ).length,
  };
};

const WCAG_PRINCIPLES: Readonly<Record<string, string>> = {
  "1": "Perceivable",
  "2": "Operable",
  "3": "Understandable",
  "4": "Robust",
};

export const convertToAccessibilityIssues = (
  results: WCAG22CheckResult[],
): AccessibilityIssue[] => {
  return results
    .filter((result: WCAG22CheckResult): boolean => !result.passed)
    .map(
      (
        result: WCAG22CheckResult,
      ): {
        severity: "Moderate" | "Minor";
        message: string;
        element: Element;
        recommendation: string;
        wcagPrinciple: string;
        wcagGuideline: string;
        wcagLevel: "AA" | "AAA";
        isAutofixed: boolean;
        fix?: AutoFixRecord;
        timestamp: number;
      } => ({
        severity: result.wcagLevel === "AAA" ? "Minor" : "Moderate",
        message: result.message,
        element: result.element,
        recommendation: result.recommendation,
        wcagPrinciple:
          WCAG_PRINCIPLES[result.wcagGuideline.charAt(0)] ?? "Operable",
        wcagGuideline: result.wcagGuideline,
        wcagLevel: result.wcagLevel,
        isAutofixed: result.isAutofixed || false,
        ...(result.fix ? { fix: cloneAutoFixRecord(result.fix) } : {}),
        timestamp: Date.now(),
      }),
    );
};

export const autoFixWCAG22Results = (
  results: WCAG22CheckResult[],
  options: WCAG22AutoFixOptions = {},
): WCAG22CheckResult[] =>
  withStyleCache((): WCAG22CheckResult[] => applyWCAG22Fixes(results, options));

export const runWCAG22Checks = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
): WCAG22CheckResult[] =>
  withScanCache((): WCAG22CheckResult[] =>
    withStyleCache((): WCAG22CheckResult[] =>
      collectWCAG22Results(root, includeShadowDOM),
    ),
  );
