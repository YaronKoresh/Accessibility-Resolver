import {
  type AutoFixChange,
  type AutoFixRecord,
  captureElementFix,
} from "../utils";

import {
  ARIA_ATTRIBUTES,
  type ARIAValidationResult,
  validateARIAReference,
} from "./aria-validator";

const isSingleToken = (value: string): boolean => /^\S+$/.test(value);

export const autoFixARIAReference = (
  result: ARIAValidationResult,
): AutoFixRecord | null => {
  if (result.unreachableIds.length > 0) return null;

  const targets: Array<[string, Element]> = [];
  for (const id of result.missingIds) {
    if (!Object.prototype.hasOwnProperty.call(result.suggestions, id)) {
      return null;
    }
    const suggestion: Element = result.suggestions[id];
    if (suggestion.id || !isSingleToken(id)) return null;
    if (
      targets.some(
        ([, element]: [string, Element]): boolean => element === suggestion,
      )
    ) {
      return null;
    }
    targets.push([id, suggestion]);
  }
  if (targets.length === 0) return null;

  const changes: AutoFixChange[] = [];
  for (const [id, element] of targets) {
    changes.push(
      ...captureElementFix(element, (): void => {
        element.setAttribute("id", id);
      }).changes,
    );
  }

  const check: ARIAValidationResult = validateARIAReference(
    result.element,
    result.attribute as Parameters<typeof validateARIAReference>[1],
  );
  if (!check.isValid) {
    for (const [, element] of targets) element.removeAttribute("id");
    return null;
  }

  return {
    description: `Gave the element that ${result.attribute} most likely meant the id it points to.`,
    changes,
  };
};

const editDistanceAtMostOne = (a: string, b: string): boolean => {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i: number = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  const [longer, shorter]: [string, string] =
    a.length > b.length ? [a, b] : [b, a];
  return longer.slice(i + 1) === shorter.slice(i);
};

export const findARIAAttributeCorrection = (
  element: Element,
  name: string,
): string | null => {
  const matches: string[] = [];
  for (const known of ARIA_ATTRIBUTES) {
    if (editDistanceAtMostOne(name, known)) matches.push(known);
  }
  if (matches.length !== 1) return null;
  return element.hasAttribute(matches[0]) ? null : matches[0];
};

export const autoFixUnknownARIAAttribute = (
  element: Element,
  name: string,
): AutoFixRecord | null => {
  const correct: string | null = findARIAAttributeCorrection(element, name);
  if (!correct) return null;
  const value: string = element.getAttribute(name) ?? "";
  const { changes } = captureElementFix(element, (): void => {
    element.setAttribute(correct, value);
    element.removeAttribute(name);
  });
  return {
    description: `Renamed the misspelled attribute ${name} to ${correct}.`,
    changes,
  };
};
