import type { IssueSeverity } from "../utils";

import type { KeyboardCheckResult } from "./keyboard";

export interface Finding {
  element: Element;

  relatedElements?: Element[];

  guideline: string;

  criterion: string;

  severity: IssueSeverity;

  message: string;

  recommendation: string;

  level?: "A" | "AA";
}

export const toCheckResult = (finding: Finding): KeyboardCheckResult => ({
  passed: false,
  element: finding.element,
  ...(finding.relatedElements
    ? { relatedElements: finding.relatedElements }
    : {}),
  criterion: finding.criterion,
  wcagGuideline: finding.guideline,
  wcagLevel: finding.level ?? "A",
  severity: finding.severity,
  message: finding.message,
  recommendation: finding.recommendation,
});

export const tagOf = (element: Element): string =>
  element.tagName.toLowerCase();

export const describeElementTag = (element: Element): string => {
  const role: string | null = element.getAttribute("role");
  return role ? `<${tagOf(element)} role="${role}">` : `<${tagOf(element)}>`;
};
