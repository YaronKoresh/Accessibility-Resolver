import { describe, expect, it } from "vitest";

import {
  convertToAccessibilityIssues,
  type WCAG22CheckResult,
} from "../src/rules/wcag22";
import type { AccessibilityIssue } from "../src/utils";

const failed = (
  wcagGuideline: string,
  wcagLevel: "AA" | "AAA",
): WCAG22CheckResult => ({
  passed: false,
  element: {} as Element,
  criterion: "Example",
  wcagGuideline,
  wcagLevel,
  message: "Example failure",
});

describe("WCAG 2.2 issue conversion", (): void => {
  it("rates AAA failures as minor and AA failures as moderate", (): void => {
    const issues: AccessibilityIssue[] = convertToAccessibilityIssues([
      failed("2.5.8", "AA"),
      failed("2.4.13", "AAA"),
    ]);

    expect(
      issues.map((issue: AccessibilityIssue): string => issue.severity),
    ).toEqual(["Moderate", "Minor"]);
  });

  it("names the principle from the criterion number", (): void => {
    const issues: AccessibilityIssue[] = convertToAccessibilityIssues([
      failed("1.4.3", "AA"),
      failed("2.5.8", "AA"),
      failed("3.3.2", "AA"),
      failed("4.1.2", "AA"),
    ]);

    expect(
      issues.map(
        (issue: AccessibilityIssue): string | undefined => issue.wcagPrinciple,
      ),
    ).toEqual(["Perceivable", "Operable", "Understandable", "Robust"]);
  });

  it("skips checks that passed", (): void => {
    expect(
      convertToAccessibilityIssues([
        { ...failed("2.5.8", "AA"), passed: true },
      ]),
    ).toEqual([]);
  });
});
