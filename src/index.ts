import type { ScannerOptions, ScanReport } from "./core/scanner";
import type {
  AccessibilityIssue,
  AutoFixRecord,
  IssueSeverity,
  WCAGLevel,
} from "./utils";

export { AR_CONFIG } from "./config";
export type { ARConfig } from "./config";

export {
  blendColors,
  captureElementFix,
  diffElementSnapshots,
  escapeHtml,
  formatAutoFixChange,
  generateUniqueElementId,
  getContrastRatioBetweenColors,
  getDeviceOrientation,
  getDeviceType,
  getEffectiveBackgroundColorOfElement,
  getLuminanceFromRgb,
  hasAccessibleNameForElement,
  hasAriaLabel,
  hasAriaLabelledby,
  hasExplicitLabel,
  hasFigcaption,
  hasImageAlt,
  hasImageWithAltInAnchor,
  hasParentLabel,
  hasTextOrValue,
  hasTitleAttr,
  hslToRgb,
  isTextLargeForWCAG,
  isVisuallyHidden,
  originalElementStylesMap,
  parseCssColorString,
  restoreOriginalInlineStyle,
  rgbToHsl,
  snapshotElement,
  storeOriginalInlineStyle,
} from "./utils";

export type {
  AccessibilityIssue,
  AutoFixChange,
  AutoFixChangeKind,
  AutoFixRecord,
  ElementSnapshot,
  HSLColor,
  IssueSeverity,
  RGBAColor,
  WCAGLevel,
} from "./utils";

export {
  findShadowContext,
  getFormElementsWithShadow,
  getHeadingElementsWithShadow,
  getImageElementsWithShadow,
  getInteractiveElementsWithShadow,
  getLandmarkElementsWithShadow,
  getRootNode,
  getShadowHost,
  getShadowRoot,
  hasOpenShadowRoot,
  isInShadowDOM,
  querySelectorAllWithShadow,
  traverseShadowDOM,
} from "./core/shadow-dom";

export type {
  ShadowDOMTraversalOptions,
  ShadowDOMTraversalResult,
} from "./core/shadow-dom";

export {
  ARIA_ATTRIBUTES,
  ARIA_ID_REFERENCE_ATTRIBUTES,
  ARIA_MULTI_ID_REFERENCE_ATTRIBUTES,
  ARIA_POPUP_REFERENCE_ATTRIBUTES,
  describeARIATarget,
  getARIAExpandedState,
  findUnknownARIAAttributes,
  repairARIAReference,
  repairElementARIAReferences,
  suggestARIATarget,
  validateARIAReference,
  validateARIAReferences,
  validateAriaDescribedby,
  validateAriaLabelledby,
  validateElementARIAReferences,
} from "./core/aria-validator";

export type {
  ARIAValidationReport,
  ARIAValidationResult,
  UnknownARIAAttribute,
} from "./core/aria-validator";

export {
  autoFixFocusAppearance,
  autoFixTargetSize,
  autoFixWCAG22Results,
  checkFocusAppearance,
  checkFocusVisible,
  checkTargetSize,
  convertToAccessibilityIssues,
  getWCAG22Summary,
  runWCAG22Checks,
} from "./rules/wcag22";

export {
  checkFocusableInAriaHidden,
  checkFocusStopRendered,
  checkPositiveTabindex,
  runKeyboardChecks,
} from "./rules/keyboard";

export type { KeyboardCheckResult } from "./rules/keyboard";

export {
  checkControlName,
  checkImageAlternative,
  checkPlaceholderContrast,
  checkTextContrast,
  getAccessibleName,
  runContentChecks,
} from "./rules/content";

export type { ContentCheckResult } from "./rules/content";

export {
  checkBypassBlocks,
  checkDuplicateIds,
  checkPageLanguage,
  checkPageTitle,
  checkTimedRefresh,
  runStructureChecks,
} from "./rules/structure";

export type { StructureCheckResult } from "./rules/structure";

export {
  getClickSignal,
  stopTrackingClickListeners,
  trackClickListeners,
} from "./rules/interaction";

export type { ClickSignal } from "./rules/interaction";

export { computeAccessibleName } from "./rules/accname";

export { getBackdrop } from "./rules/backdrop";

export type { Backdrop } from "./rules/backdrop";

export type { AccessibleName, NameSource } from "./rules/accname";

export {
  DEFAULT_CONFORMANCE_TARGET,
  describeConformanceTarget,
  getWCAGCriterion,
  isWithinConformanceTarget,
  resolveConformanceTarget,
  WCAG_CRITERIA,
} from "./rules/criteria";

export type {
  ConformanceLevel,
  ConformanceTarget,
  WCAGCriterion,
  WCAGVersion,
} from "./rules/criteria";

export type {
  FocusAppearanceCheckResult,
  TargetSizeCheckResult,
  WCAG22AutoFixOptions,
  WCAG22CheckResult,
} from "./rules/wcag22";

import {
  AccessibilityScanner,
  applyStylesAndLog as _applyStylesAndLog,
  clearIssues as _clearIssues,
  exportIssues as _exportIssues,
  getIssues as _getIssues,
  logIssue as _logIssue,
  quickScan as _quickScan,
  setAttributeAndLog as _setAttributeAndLog,
} from "./core/scanner";

export { AccessibilityScanner };
export const logIssue: (
  severity: IssueSeverity,
  message: string,
  element?: Element | null,
  recommendation?: string,
  wcagPrinciple?: string,
  wcagGuideline?: string,
  isAutofixed?: boolean,
  wcagLevel?: WCAGLevel,
  fix?: AutoFixRecord,
) => AccessibilityIssue = _logIssue;
export const setAttributeAndLog: (
  element: Element,
  attr: string,
  value: string,
  severity: IssueSeverity,
  message: string,
  recommendation: string,
  wcagPrinciple: string,
  wcagGuideline: string,
  wcagLevel?: WCAGLevel,
) => number = _setAttributeAndLog;
export const applyStylesAndLog: (
  element: Element,
  styles: Record<string, string>,
  severity: IssueSeverity,
  message: string,
  recommendation: string,
  wcagPrinciple: string,
  wcagGuideline: string,
  wcagLevel?: WCAGLevel,
) => number = _applyStylesAndLog;
export const clearIssues: () => void = _clearIssues;
export const getIssues: () => AccessibilityIssue[] = _getIssues;
export const quickScan: (options?: ScannerOptions) => Promise<ScanReport> =
  _quickScan;
export const exportIssues: () => AccessibilityIssue[] = _exportIssues;

export type { ScanReport, ScannerOptions } from "./core/scanner";

export const VERSION = "1.1.0" as const;

export const init = (options: ScannerOptions = {}): void => {
  console.log(
    "%c Made by Yaron Koresh ",
    "background:#1565c0;color:white;font-size:1em;font-weight:bold;padding:5px 10px;border-radius:3px;",
  );
  console.log(
    `%c Accessibility Resolver v${VERSION} - ESM Edition `,
    "background:#1565c0;color:white;font-size:0.9em;padding:3px 8px;border-radius:3px;",
  );

  const scanner: AccessibilityScanner = new AccessibilityScanner({
    includeShadowDOM: true,
    autoFix: true,
    logResults: true,
    ...options,
  });

  scanner
    .scan()
    .then((report: ScanReport): void => {
      const store = (latest: ScanReport): void => {
        (
          window as unknown as { accessibilityScanGlobalResults: ScanReport }
        ).accessibilityScanGlobalResults = latest;
      };
      store(report);

      scanner.setupMutationObserver(store);
      return void 0;
    })
    .catch((error: unknown): void => {
      console.error("Accessibility Resolver failed to initialize:", error);
    });
};
