import { getPointerTarget } from "./visibility";

export interface FocusProbeResult {
  outlineStyle: string;

  outlineWidth: string;

  outlineColor: string;

  outlineOffset: string;

  boxShadow: string;

  hasIndicator: boolean;

  hasOutline: boolean;

  hasBox: boolean;

  isKeyboardStyled: boolean;
}

const REPLACEMENT_PROPERTIES: ReadonlyArray<string> = [
  "border-top-color",
  "border-top-width",
  "border-bottom-color",
  "border-bottom-width",
  "background-color",
  "text-decoration-line",
];

let isProbeEnabled: boolean = true;

let probeCache: WeakMap<Element, FocusProbeResult> = new WeakMap<
  Element,
  FocusProbeResult
>();

export const setFocusProbeEnabled = (enabled: boolean): void => {
  isProbeEnabled = enabled;
};

export const clearFocusProbeCache = (): void => {
  probeCache = new WeakMap<Element, FocusProbeResult>();
};

interface IndicatorSnapshot {
  outline: string;

  hasOutline: boolean;

  boxShadow: string;

  replacements: string[];
}

const readSnapshot = (element: Element): IndicatorSnapshot => {
  const style: CSSStyleDeclaration = window.getComputedStyle(element);
  const hasOutline: boolean =
    style.outlineStyle !== "none" &&
    style.outlineStyle !== "" &&
    parseFloat(style.outlineWidth) > 0;
  return {
    outline: [style.outlineStyle, style.outlineWidth, style.outlineColor].join(
      " ",
    ),
    hasOutline,
    boxShadow: style.boxShadow,
    replacements: REPLACEMENT_PROPERTIES.map((property: string): string =>
      style.getPropertyValue(property),
    ),
  };
};

const hasVisibleShadow = (boxShadow: string): boolean =>
  boxShadow !== "" && boxShadow !== "none";

const gainedIndicator = (
  before: IndicatorSnapshot,
  after: IndicatorSnapshot,
): boolean =>
  (after.hasOutline && after.outline !== before.outline) ||
  (hasVisibleShadow(after.boxShadow) && after.boxShadow !== before.boxShadow) ||
  after.replacements.some(
    (value: string, index: number): boolean =>
      value !== before.replacements[index],
  );

const isFocusFree = (owner: Document): boolean => {
  const active: Element | null = owner.activeElement;
  return (
    active === null || active === owner.body || active === owner.documentElement
  );
};

const isFocused = (element: Element): boolean => {
  const root: Node = element.getRootNode();
  return (root as Partial<DocumentOrShadowRoot>).activeElement === element;
};

const matchesKeyboardFocus = (element: Element): boolean => {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
};

export const probeFocus = (element: Element): FocusProbeResult | null => {
  if (!isProbeEnabled) return null;
  const known: FocusProbeResult | undefined = probeCache.get(element);
  if (known) return known;
  const target: Partial<HTMLElement> = element as Partial<HTMLElement>;
  if (typeof target.focus !== "function" || typeof target.blur !== "function") {
    return null;
  }
  if (!isFocusFree(element.ownerDocument)) return null;

  const before: IndicatorSnapshot = readSnapshot(element);
  target.focus({ preventScroll: true });
  if (!isFocused(element)) {
    target.blur();
    return null;
  }
  const after: IndicatorSnapshot = readSnapshot(element);
  const style: CSSStyleDeclaration = window.getComputedStyle(element);
  const result: FocusProbeResult = {
    outlineStyle: style.outlineStyle,
    outlineWidth: style.outlineWidth,
    outlineColor: style.outlineColor,
    outlineOffset: style.outlineOffset,
    boxShadow: style.boxShadow,
    hasIndicator: gainedIndicator(before, after),
    hasOutline: after.hasOutline && after.outline !== before.outline,
    hasBox: getPointerTarget(element).state !== "empty",
    isKeyboardStyled: matchesKeyboardFocus(element),
  };
  target.blur();
  probeCache.set(element, result);
  return result;
};
