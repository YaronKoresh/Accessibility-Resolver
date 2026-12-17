import { querySelectorAllWithShadow } from "../core/shadow-dom";
import type { IssueSeverity } from "../utils";

import { probeFocus } from "./focus-probe";
import {
  computeElementRendered,
  getComposedParent,
  getPointerTarget,
  isKeyboardFocusable,
} from "./visibility";

export interface KeyboardCheckResult {
  passed: boolean;

  element: Element;

  relatedElements?: Element[];

  criterion: string;

  wcagGuideline: string;

  wcagLevel: "A" | "AA";

  severity: IssueSeverity;

  message: string;

  recommendation?: string;
}

const FOCUSABLE_SELECTOR =
  'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, audio[controls], video[controls], [contenteditable=""], [contenteditable="true"], [tabindex]' as const;

const findAriaHiddenAncestor = (element: Element): Element | null => {
  let node: Element | null = element;
  while (node) {
    if (node.getAttribute("aria-hidden") === "true") return node;
    node = getComposedParent(node);
  }
  return null;
};

const describeAncestor = (element: Element, ancestor: Element): string => {
  if (ancestor === element) return "the element itself";
  const tagName: string = ancestor.tagName.toLowerCase();
  return ancestor.id ? `<${tagName} id="${ancestor.id}">` : `<${tagName}>`;
};

export const checkFocusableInAriaHidden = (
  element: Element,
): KeyboardCheckResult => {
  const hiddenAncestor: Element | null = findAriaHiddenAncestor(element);
  const passed: boolean = hiddenAncestor === null;
  return {
    passed,
    element,
    criterion: "Name, Role, Value",
    wcagGuideline: "4.1.2",
    wcagLevel: "A",
    severity: "Critical",
    message: hiddenAncestor
      ? `Keyboard-focusable element is hidden from assistive technology by aria-hidden="true" on ${describeAncestor(element, hiddenAncestor)}`
      : "Keyboard-focusable element is exposed to assistive technology",
    recommendation: passed
      ? undefined
      : 'A screen reader user reaches this element with Tab and hears nothing. Remove aria-hidden="true" if the element is meant to be used, or take the element out of the focus order with tabindex="-1", the disabled attribute, the inert attribute or display: none.',
  };
};

const readTabindex = (element: Element): number | null => {
  const value: string | null = element.getAttribute("tabindex");
  if (value === null) return null;
  const parsed: number = parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

export const checkPositiveTabindex = (
  element: Element,
): KeyboardCheckResult => {
  const tabindex: number | null = readTabindex(element);
  const passed: boolean = tabindex === null || tabindex <= 0;
  return {
    passed,
    element,
    criterion: "Focus Order",
    wcagGuideline: "2.4.3",
    wcagLevel: "A",
    severity: "Moderate",
    message: passed
      ? "Element follows the document focus order"
      : `Positive tabindex="${tabindex}" moves the element ahead of the rest of the page in the focus order`,
    recommendation: passed
      ? undefined
      : 'Elements with a positive tabindex receive focus before everything else, whatever their place on the page. Use tabindex="0" and put the element where it belongs in the DOM order.',
  };
};

const documentHasLayout = (element: Element): boolean => {
  const rect: DOMRect =
    element.ownerDocument.documentElement.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

export const checkFocusStopRendered = (
  element: Element,
): KeyboardCheckResult => {
  const passed: boolean =
    !documentHasLayout(element) ||
    getPointerTarget(element).state !== "empty" ||
    probeFocus(element)?.hasBox === true;
  return {
    passed,
    element,
    criterion: "Focus Visible",
    wcagGuideline: "2.4.7",
    wcagLevel: "AA",
    severity: "Critical",
    message: passed
      ? "Keyboard-focusable element has a rendered box"
      : "Keyboard focus lands on an element with no rendered box, so the user cannot see where the focus is",
    recommendation: passed
      ? undefined
      : 'The element and its content measure 0 by 0 pixels but it is still in the focus order. Take it out of the focus order while it is unused (tabindex="-1", the disabled attribute, the inert attribute or display: none), or give it visible content.',
  };
};

export const runKeyboardChecks = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
): KeyboardCheckResult[] => {
  const elements: Element[] = includeShadowDOM
    ? querySelectorAllWithShadow(FOCUSABLE_SELECTOR, root)
    : Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR));
  const results: KeyboardCheckResult[] = [];
  for (const element of elements) {
    if (!isKeyboardFocusable(element) || !computeElementRendered(element)) {
      continue;
    }
    results.push(checkFocusableInAriaHidden(element));
    results.push(checkPositiveTabindex(element));
    results.push(checkFocusStopRendered(element));
  }
  return results;
};
