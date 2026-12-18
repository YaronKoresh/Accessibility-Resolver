import { querySelectorAllWithShadow } from "../core/shadow-dom";
import {
  blendColors,
  getContrastRatioBetweenColors,
  isTextLargeForWCAG,
  parseCssColorString,
  type RGBAColor,
} from "../utils";

import { cleanText, getAccessibleName, readPseudoStyle } from "./accname";
import { type Backdrop, getBackdrop } from "./backdrop";
import type { KeyboardCheckResult } from "./keyboard";
import {
  computeElementRendered,
  getComposedParent,
  getPointerTarget,
  isHiddenFromAssistiveTechnology,
} from "./visibility";

export { getAccessibleName } from "./accname";

export type ContentCheckResult = KeyboardCheckResult;

const TEXT_CONTRAST_NORMAL = 4.5 as const;
const TEXT_CONTRAST_LARGE = 3 as const;
const MIN_TEXT_BOX_PX = 2 as const;

const IMAGE_SELECTOR =
  'img, area[href], input[type="image"], [role="img"]' as const;

const NAMED_CONTROL_SELECTOR =
  'button, a[href], summary, select, textarea, input:not([type="hidden"]):not([type="image"]), [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="combobox"], [role="textbox"], [role="slider"]' as const;

const clean: (text: string | null | undefined) => string = cleanText;

const isDecorative = (element: Element): boolean => {
  const role: string = clean(element.getAttribute("role")).toLowerCase();
  return role === "presentation" || role === "none";
};

const describeTag = (element: Element): string => {
  const role: string | null = element.getAttribute("role");
  const tagName: string = element.tagName.toLowerCase();
  return role ? `<${tagName} role="${role}">` : `<${tagName}>`;
};

export const checkImageAlternative = (element: Element): ContentCheckResult => {
  const tagName: string = element.tagName.toLowerCase();
  const isMarkedDecorative: boolean =
    isDecorative(element) ||
    (tagName === "img" && element.getAttribute("alt") === "");
  const passed: boolean =
    isMarkedDecorative || getAccessibleName(element) !== "";
  return {
    passed,
    element,
    criterion: "Non-text Content",
    wcagGuideline: "1.1.1",
    wcagLevel: "A",
    severity: "Critical",
    message: passed
      ? "Image has a text alternative or is marked as decorative"
      : `Image ${describeTag(element)} has no text alternative`,
    recommendation: passed
      ? undefined
      : 'Add an alt attribute that says what the image shows or does. Use alt="" only for an image that is purely decorative.',
  };
};

export const checkControlName = (element: Element): ContentCheckResult => {
  const passed: boolean = getAccessibleName(element) !== "";
  const tagName: string = element.tagName.toLowerCase();
  const isField: boolean =
    tagName === "input" || tagName === "select" || tagName === "textarea";
  return {
    passed,
    element,
    criterion: "Name, Role, Value",
    wcagGuideline: "4.1.2",
    wcagLevel: "A",
    severity: "Critical",
    message: passed
      ? "Control has an accessible name"
      : `Control ${describeTag(element)} has no accessible name`,
    recommendation: passed
      ? undefined
      : isField
        ? "Connect a visible label with <label for>, or add aria-label or aria-labelledby. A placeholder alone disappears when the user types."
        : "Add visible text, an alt attribute on the image inside it, or aria-label, so a screen reader can announce what the control does.",
  };
};

const hasOwnText = (element: Element): boolean =>
  Array.from(element.childNodes).some(
    (node: ChildNode): boolean =>
      node.nodeType === 3 && clean(node.textContent) !== "",
  );

const isFadedOut = (element: Element): boolean => {
  let node: Element | null = element;
  while (node) {
    if (parseFloat(window.getComputedStyle(node).opacity) === 0) return true;
    node = getComposedParent(node);
  }
  return false;
};

const isTextMeasurable = (element: Element): boolean => {
  if ((element as Partial<HTMLButtonElement>).disabled === true) return false;
  if (element.closest('[aria-disabled="true"], [inert]')) return false;
  if (!computeElementRendered(element) || isFadedOut(element)) return false;
  const target: ReturnType<typeof getPointerTarget> = getPointerTarget(element);
  return (
    target.state === "visible" &&
    target.rect.width >= MIN_TEXT_BOX_PX &&
    target.rect.height >= MIN_TEXT_BOX_PX
  );
};

const formatColor = (color: RGBAColor): string =>
  `rgb(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(color[2])})`;

const fade = (
  color: RGBAColor,
  behind: RGBAColor,
  opacity: number,
): RGBAColor => blendColors([color[0], color[1], color[2], opacity], behind);

const applyOpacity = (
  element: Element,
  source: Element | null,
  text: RGBAColor,
  background: RGBAColor,
): [RGBAColor, RGBAColor] => {
  let shownText: RGBAColor = text;
  let shownBackground: RGBAColor = background;
  let node: Element | null = element;
  while (node) {
    const opacity: number = parseFloat(window.getComputedStyle(node).opacity);
    const parent: Element | null = getComposedParent(node);
    if (opacity < 1) {
      const behind: RGBAColor = parent
        ? getBackdrop(parent, element).colors[0]
        : [255, 255, 255, 1];
      shownText = fade(shownText, behind, opacity);
      if (source && (node === source || node.contains(source))) {
        shownBackground = fade(shownBackground, behind, opacity);
      }
    }
    node = parent;
  }
  return [shownText, shownBackground];
};

interface ContrastMeasurement {
  result: ContentCheckResult;

  unmeasuredSource: Element | null;
}

const measureContrast = (
  element: Element,
  textColor: RGBAColor,
  subject: string,
): ContrastMeasurement => {
  const backdrop: Backdrop = getBackdrop(element, element, true);
  const pairs: Array<[RGBAColor, RGBAColor]> = backdrop.colors.map(
    (background: RGBAColor): [RGBAColor, RGBAColor] =>
      applyOpacity(
        element,
        backdrop.source,
        blendColors(textColor, background),
        background,
      ),
  );
  const ratios: number[] = pairs.map(
    ([text, background]: [RGBAColor, RGBAColor]): number =>
      getContrastRatioBetweenColors(text, background),
  );
  const ratio: number = backdrop.isExact
    ? Math.min(...ratios)
    : Math.max(...ratios);
  const required: number = isTextLargeForWCAG(element)
    ? TEXT_CONTRAST_LARGE
    : TEXT_CONTRAST_NORMAL;
  const isUnmeasured: boolean = backdrop.hasImage && !backdrop.isImageMeasured;
  const passed: boolean =
    textColor[3] === 0 || (!isUnmeasured && ratio >= required);
  const [worstText, worstBackground]: [RGBAColor, RGBAColor] =
    pairs[ratios.indexOf(ratio)];
  const base: Omit<ContentCheckResult, "severity" | "message"> = {
    passed,
    element,
    criterion: "Contrast (Minimum)",
    wcagGuideline: "1.4.3",
    wcagLevel: "AA",
  };
  if (!passed && isUnmeasured) {
    return {
      unmeasuredSource: backdrop.source,
      result: {
        ...base,
        severity: "Info",
        message: `${subject} contrast could not be measured: the background image behind it cannot be read`,
        recommendation: `Check by eye that the text has a contrast of at least ${required}:1 against every part of the image it covers.`,
      },
    };
  }
  return {
    unmeasuredSource: null,
    result: {
      ...base,
      severity: "Moderate",
      message: passed
        ? `${subject} contrast meets the minimum`
        : `${subject} contrast is ${ratio.toFixed(2)}:1, below the required ${required}:1 (${formatColor(worstText)} on ${formatColor(worstBackground)})`,
      recommendation: passed
        ? undefined
        : `Darken or lighten the text or its background until the contrast is at least ${required}:1.`,
    },
  };
};

const measureTextContrast = (element: Element): ContrastMeasurement =>
  measureContrast(
    element,
    parseCssColorString(window.getComputedStyle(element).color),
    "Text",
  );

const readPlaceholderColor = (element: Element): RGBAColor => {
  const style: CSSStyleDeclaration =
    readPseudoStyle(element, "::placeholder") ??
    window.getComputedStyle(element);
  const color: RGBAColor = parseCssColorString(style.color);
  const opacity: number = parseFloat(style.opacity);
  return [
    color[0],
    color[1],
    color[2],
    color[3] * (Number.isNaN(opacity) ? 1 : opacity),
  ];
};

const measurePlaceholderContrast = (element: Element): ContrastMeasurement =>
  measureContrast(element, readPlaceholderColor(element), "Placeholder text");

export const checkTextContrast = (element: Element): ContentCheckResult =>
  measureTextContrast(element).result;

export const checkPlaceholderContrast = (
  element: Element,
): ContentCheckResult => measurePlaceholderContrast(element).result;

const showsPlaceholder = (element: Element): boolean =>
  clean(element.getAttribute("placeholder")) !== "" &&
  ((element as Partial<HTMLInputElement>).value ?? "") === "";

const collect = (
  selector: string,
  root: Element | Document,
  includeShadowDOM: boolean,
): Element[] =>
  includeShadowDOM
    ? querySelectorAllWithShadow(selector, root)
    : Array.from(root.querySelectorAll(selector));

const findShownImage = (element: Element): Element | null => {
  if (element.tagName.toLowerCase() !== "area") return element;
  const name: string = clean(element.closest("map")?.getAttribute("name"));
  if (!name) return null;
  const scope: Document | ShadowRoot = element.getRootNode() as
    Document | ShadowRoot;
  if (typeof scope.querySelectorAll !== "function") return null;
  return (
    Array.from(scope.querySelectorAll("img[usemap], object[usemap]")).find(
      (image: Element): boolean =>
        clean(image.getAttribute("usemap")).replace(/^#/, "") === name &&
        !isHiddenFromAssistiveTechnology(image),
    ) ?? null
  );
};

export const runContentChecks = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
): ContentCheckResult[] => {
  const results: ContentCheckResult[] = [];
  for (const element of collect(IMAGE_SELECTOR, root, includeShadowDOM)) {
    const shown: Element | null = findShownImage(element);
    if (!shown || isHiddenFromAssistiveTechnology(shown)) continue;
    results.push(checkImageAlternative(element));
  }
  for (const element of collect(
    NAMED_CONTROL_SELECTOR,
    root,
    includeShadowDOM,
  )) {
    if (isHiddenFromAssistiveTechnology(element)) continue;
    results.push(checkControlName(element));
  }
  const unmeasured: Set<Element | null> = new Set<Element | null>();
  const addContrast = (measurement: ContrastMeasurement): void => {
    if (measurement.unmeasuredSource) {
      if (unmeasured.has(measurement.unmeasuredSource)) return;
      unmeasured.add(measurement.unmeasuredSource);
    }
    results.push(measurement.result);
  };
  for (const element of collect("body *", root, includeShadowDOM)) {
    if (!isTextMeasurable(element)) continue;
    if (hasOwnText(element)) addContrast(measureTextContrast(element));
    if (showsPlaceholder(element)) {
      addContrast(measurePlaceholderContrast(element));
    }
  }
  return results;
};
