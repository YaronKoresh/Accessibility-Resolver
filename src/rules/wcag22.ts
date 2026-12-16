import { AR_CONFIG } from "../config";
import { querySelectorAllWithShadow } from "../core/shadow-dom";
import {
  type AccessibilityIssue,
  blendColors,
  getContrastRatioBetweenColors,
  getEffectiveBackgroundColorOfElement,
  parseCssColorString,
  type RGBAColor,
} from "../utils";

import { type FocusedStyle, getFocusedStyle } from "./focus-style";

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

  const { spacing, clearsNeighbours } = measureTargetSpacing(element);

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

  for (const sibling of Array.from(
    scope.querySelectorAll(TARGET_NEIGHBOUR_SELECTOR),
  )) {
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
  const htmlElement: HTMLElement = element as HTMLElement;

  try {
    htmlElement.setAttribute("data-ar-focus-fix", "true");

    const root: Node = htmlElement.getRootNode?.() ?? document;
    const inShadowRoot: boolean =
      typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot;
    const styleParent: ParentNode = inShadowRoot
      ? (root as ShadowRoot)
      : document.head;

    const alreadyAdded: boolean = inShadowRoot
      ? !!(root as ShadowRoot).querySelector("#ar-focus-appearance-fix")
      : !!document.getElementById("ar-focus-appearance-fix");

    if (!alreadyAdded) {
      const style: HTMLStyleElement = document.createElement("style");
      style.id = "ar-focus-appearance-fix";
      style.textContent = `
        [data-ar-focus-fix]:focus-visible {
          outline: 3px solid #0056b3 !important;
          outline-offset: 2px !important;
          box-shadow: 0 0 0 4px rgba(0, 86, 179, 0.25) !important;
        }
      `;
      styleParent.appendChild(style);
    }

    return true;
  } catch {
    return false;
  }
};

export const autoFixWCAG22Results = (
  results: WCAG22CheckResult[],
): WCAG22CheckResult[] => {
  for (const result of results) {
    if (result.passed || result.isAutofixed) continue;

    let fixed: boolean = false;
    if (result.wcagGuideline === "2.5.8") {
      fixed = autoFixTargetSize(result.element);
    } else if (result.wcagGuideline === "2.4.13") {
      fixed = autoFixFocusAppearance(result.element);
    }

    if (fixed) {
      result.isAutofixed = true;
    }
  }

  return results;
};

const isElementRendered = (element: Element): boolean => {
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

export const runWCAG22Checks = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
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
        timestamp: Date.now(),
      }),
    );
};
