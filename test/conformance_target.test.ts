import { JSDOM } from "jsdom";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  AccessibilityScanner,
  type ScannerOptions,
  type ScanReport,
} from "../src/core/scanner";
import {
  type ConformanceTarget,
  describeBeyondTarget,
  describeConformanceTarget,
  getWCAGCriterion,
  isWithinConformanceTarget,
  resolveConformanceTarget,
} from "../src/rules/criteria";
import type { AccessibilityIssue } from "../src/utils";

import { mockFixedLayout, mockLayout } from "./layout_support";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM(
    "<!doctype html><html><head></head><body></body></html>",
  );
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("MutationObserver", dom.window.MutationObserver);
  vi.stubGlobal("CSS", { escape: (value: string): string => value });
  vi.stubGlobal("Document", dom.window.Document);
  vi.stubGlobal("ShadowRoot", dom.window.ShadowRoot);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubGlobal("Element", dom.window.Element);
  vi.stubGlobal("Node", dom.window.Node);
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

beforeEach((): void => {
  mockFixedLayout(10);
});

afterEach((): void => {
  vi.restoreAllMocks();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const WCAG_20_AA: ConformanceTarget = { version: "2.0", level: "AA" };

const PAGE =
  "<style>.b:focus{outline:none}</style>" +
  '<button id="small" class="b">a</button><button id="next" class="b">b</button>';

const scanPage = async (options: ScannerOptions): Promise<ScanReport> => {
  document.body.innerHTML = PAGE;
  const scanner: AccessibilityScanner = new AccessibilityScanner({
    checkPage: false,
    logResults: false,
    ...options,
  });
  return scanner.scan();
};

const byGuideline = (
  report: ScanReport,
  guideline: string,
): AccessibilityIssue[] =>
  report.issues.filter(
    (issue: AccessibilityIssue): boolean => issue.wcagGuideline === guideline,
  );

describe("criteria registry", (): void => {
  it("knows the version and level of every criterion the scanner checks", (): void => {
    expect(getWCAGCriterion("2.4.7")).toEqual({
      id: "2.4.7",
      name: "Focus Visible",
      level: "AA",
      introducedIn: "2.0",
    });
    expect(getWCAGCriterion("2.5.8")?.introducedIn).toBe("2.2");
    expect(getWCAGCriterion("2.4.13")?.level).toBe("AAA");
    expect(getWCAGCriterion("9.9.9")).toBeUndefined();
    expect(getWCAGCriterion("toString")).toBeUndefined();
  });

  it("places criteria inside or outside a target by version and level", (): void => {
    expect(isWithinConformanceTarget("2.4.7", WCAG_20_AA)).toBe(true);
    expect(isWithinConformanceTarget("4.1.2", WCAG_20_AA)).toBe(true);
    expect(isWithinConformanceTarget("2.5.8", WCAG_20_AA)).toBe(false);
    expect(
      isWithinConformanceTarget("2.5.8", { version: "2.1", level: "AAA" }),
    ).toBe(false);
    expect(
      isWithinConformanceTarget("2.5.8", { version: "2.2", level: "AA" }),
    ).toBe(true);
    expect(
      isWithinConformanceTarget("2.4.13", { version: "2.2", level: "AA" }),
    ).toBe(false);
    expect(
      isWithinConformanceTarget("2.4.7", { version: "2.2", level: "A" }),
    ).toBe(false);
    expect(isWithinConformanceTarget("9.9.9", WCAG_20_AA)).toBe(true);
    expect(isWithinConformanceTarget(undefined, WCAG_20_AA)).toBe(true);
  });

  it("falls back to WCAG 2.2 AAA for missing or invalid parts", (): void => {
    expect(resolveConformanceTarget(undefined)).toEqual({
      version: "2.2",
      level: "AAA",
    });
    expect(resolveConformanceTarget({ version: "2.0" })).toEqual({
      version: "2.0",
      level: "AAA",
    });
    expect(
      resolveConformanceTarget({
        version: "3.0",
        level: "AA",
      } as unknown as ConformanceTarget),
    ).toEqual({ version: "2.2", level: "AA" });
  });

  it("describes the target and what lies beyond it", (): void => {
    expect(describeConformanceTarget(WCAG_20_AA)).toBe("WCAG 2.0 AA");
    expect(describeBeyondTarget("2.5.8", WCAG_20_AA)).toBe(
      "Not required for WCAG 2.0 AA: 2.5.8 Target Size (Minimum) is a level AA criterion introduced in WCAG 2.2.",
    );
  });
});

describe("scanner conformance target", (): void => {
  it("treats every covered criterion as required by default", async (): Promise<void> => {
    const report: ScanReport = await scanPage({ autoFix: false });
    expect(report.conformanceTarget).toEqual({ version: "2.2", level: "AAA" });
    expect(report.beyondTargetCount).toBe(0);
    expect(byGuideline(report, "2.5.8")[0].severity).toBe("Moderate");
    expect(byGuideline(report, "2.5.8")[0].wcagVersion).toBe("2.2");
    expect(byGuideline(report, "2.4.7")[0].wcagVersion).toBe("2.0");
  });

  it("demotes criteria beyond a WCAG 2.0 AA target to Info", async (): Promise<void> => {
    const report: ScanReport = await scanPage({
      autoFix: false,
      conformanceTarget: WCAG_20_AA,
    });
    const targetSize: AccessibilityIssue[] = byGuideline(report, "2.5.8");
    const appearance: AccessibilityIssue[] = byGuideline(report, "2.4.13");
    const visible: AccessibilityIssue[] = byGuideline(report, "2.4.7");
    expect(targetSize.length).toBe(2);
    expect(appearance.length).toBe(2);
    expect(visible.length).toBe(2);
    [...targetSize, ...appearance].forEach(
      (issue: AccessibilityIssue): void => {
        expect(issue.severity).toBe("Info");
        expect(issue.isBeyondTarget).toBe(true);
        expect(issue.recommendation).toContain("Not required for WCAG 2.0 AA");
      },
    );
    visible.forEach((issue: AccessibilityIssue): void => {
      expect(issue.severity).toBe("Moderate");
      expect(issue.isBeyondTarget).toBeUndefined();
    });
    expect(report.beyondTargetCount).toBe(4);
    expect(report.unresolvedCount).toBe(2);
    expect(report.bySeverity.Info.length).toBe(4);
  });

  it("does not auto-fix criteria beyond the target", async (): Promise<void> => {
    const report: ScanReport = await scanPage({
      autoFix: true,
      conformanceTarget: WCAG_20_AA,
    });
    const small: HTMLElement = document.getElementById("small")!;
    expect(small.style.minWidth).toBe("");
    expect(small.hasAttribute("data-ar-focus-fix")).toBe(true);
    byGuideline(report, "2.5.8").forEach((issue: AccessibilityIssue): void => {
      expect(issue.isAutofixed).toBe(false);
    });
    byGuideline(report, "2.4.7").forEach((issue: AccessibilityIssue): void => {
      expect(issue.isAutofixed).toBe(true);
    });
  });

  it("still fixes target size when the target includes WCAG 2.2", async (): Promise<void> => {
    vi.restoreAllMocks();
    mockLayout();
    await scanPage({
      autoFix: true,
      conformanceTarget: { version: "2.2", level: "AA" },
    });
    expect(document.getElementById("small")!.style.minWidth).toBe("24px");
  });

  it("leaves out criteria beyond the target when asked", async (): Promise<void> => {
    const report: ScanReport = await scanPage({
      autoFix: false,
      conformanceTarget: WCAG_20_AA,
      reportBeyondTarget: false,
    });
    expect(byGuideline(report, "2.5.8")).toEqual([]);
    expect(byGuideline(report, "2.4.13")).toEqual([]);
    expect(byGuideline(report, "2.4.7").length).toBe(2);
    expect(report.beyondTargetCount).toBe(0);
  });

  it("names the target in the console summary", async (): Promise<void> => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]): void => {
      lines.push(String(args[0]));
    });
    vi.spyOn(console, "groupCollapsed").mockImplementation((): void => {
      void 0;
    });
    vi.spyOn(console, "groupEnd").mockImplementation((): void => {
      void 0;
    });
    await scanPage({
      autoFix: false,
      logResults: true,
      conformanceTarget: WCAG_20_AA,
    });
    expect(
      lines.some((line: string): boolean =>
        line.includes("[WCAG 2.0 AA] 2 focus and target size checks"),
      ),
    ).toBe(true);
    expect(
      lines.some((line: string): boolean =>
        line.includes("Beyond WCAG 2.0 AA: %c4"),
      ),
    ).toBe(true);
  });
});
