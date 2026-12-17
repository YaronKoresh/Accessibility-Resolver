import { JSDOM } from "jsdom";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  AccessibilityScanner,
  clearIssues,
  exportIssues,
  getIssues,
  logIssue,
  type ScanReport,
} from "../src/core/scanner";
import type { AccessibilityIssue } from "../src/utils";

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

afterEach((): void => {
  vi.restoreAllMocks();
  clearIssues();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const isInside = (root: Element, issues: AccessibilityIssue[]): boolean =>
  issues.every((issue: AccessibilityIssue): boolean =>
    root.contains(issue.element ?? null),
  );

const createScanner = (): AccessibilityScanner =>
  new AccessibilityScanner({
    checkPage: false,
    autoFix: false,
    logResults: false,
  });

describe("scanner instance state", (): void => {
  it("keeps the issues of two scanners apart", async (): Promise<void> => {
    document.body.innerHTML =
      '<section id="one"><button aria-labelledby="missing-one">A</button></section>' +
      '<section id="two"><button aria-labelledby="missing-two">B</button><button aria-describedby="missing-three">C</button></section>';
    const one: HTMLElement = document.getElementById("one")!;
    const two: HTMLElement = document.getElementById("two")!;
    const first: AccessibilityScanner = createScanner();
    const second: AccessibilityScanner = createScanner();

    const firstReport: ScanReport = await first.scan(one);
    const secondReport: ScanReport = await second.scan(two);

    expect(firstReport.totalIssues).toBeGreaterThan(0);
    expect(secondReport.totalIssues).toBeGreaterThan(firstReport.totalIssues);
    expect(isInside(one, firstReport.issues)).toBe(true);
    expect(isInside(two, secondReport.issues)).toBe(true);
    expect(isInside(one, first.getIssues())).toBe(true);
    expect(isInside(two, second.getIssues())).toBe(true);
    expect(first.getIssues()).toEqual(firstReport.issues);
    expect(second.getIssues()).toEqual(secondReport.issues);
    expect(first.getIssues().length).toBe(firstReport.totalIssues);
  });

  it("returns a copy of the last scan from the instance", async (): Promise<void> => {
    document.body.innerHTML = '<button aria-labelledby="missing">A</button>';
    const scanner: AccessibilityScanner = createScanner();
    expect(scanner.getIssues()).toEqual([]);

    const report: ScanReport = await scanner.scan();
    const copy: AccessibilityIssue[] = scanner.getIssues();
    copy.length = 0;

    expect(scanner.getIssues().length).toBe(report.totalIssues);
    expect(report.totalIssues).toBeGreaterThan(0);
  });

  it("replaces the shared log with the most recent finished scan", async (): Promise<void> => {
    document.body.innerHTML =
      '<section id="one"><button aria-labelledby="missing-one">A</button></section>' +
      '<section id="two"><button aria-labelledby="missing-two">B</button></section>';
    const first: AccessibilityScanner = createScanner();
    const second: AccessibilityScanner = createScanner();

    logIssue("Info", "Logged by a caller", document.body);
    const firstReport: ScanReport = await first.scan(
      document.getElementById("one")!,
    );
    expect(getIssues()).toEqual(firstReport.issues);
    expect(
      firstReport.issues.some(
        (issue: AccessibilityIssue): boolean =>
          issue.message === "Logged by a caller",
      ),
    ).toBe(false);

    const secondReport: ScanReport = await second.scan(
      document.getElementById("two")!,
    );
    expect(exportIssues()).toEqual(secondReport.issues);
    expect(first.getIssues()).toEqual(firstReport.issues);
  });

  it("does not put issues logged by callers into a report", async (): Promise<void> => {
    document.body.innerHTML = '<button aria-labelledby="missing">A</button>';
    const scanner: AccessibilityScanner = createScanner();
    const report: ScanReport = await scanner.scan();

    logIssue("Info", "Logged after the scan", document.body);
    clearIssues();

    expect(getIssues()).toEqual([]);
    expect(scanner.getIssues()).toEqual(report.issues);
  });

  it("counts automatic fixes per scan", async (): Promise<void> => {
    document.body.innerHTML = '<button id="small">Go</button>';
    const fixing: AccessibilityScanner = new AccessibilityScanner({
      checkPage: false,
      autoFix: true,
      logResults: false,
    });
    const report: ScanReport = await fixing.scan();

    expect(report.autoFixedCount).toBe(
      report.issues.filter(
        (issue: AccessibilityIssue): boolean => issue.isAutofixed === true,
      ).length,
    );
    expect(report.autoFixedCount + report.unresolvedCount).toBe(
      report.totalIssues,
    );
  });

  it("reports every issue as new on the first scan", async (): Promise<void> => {
    document.body.innerHTML = '<button aria-labelledby="missing">A</button>';
    const scanner: AccessibilityScanner = createScanner();
    const first: ScanReport = await scanner.scan();

    expect(first.newIssues).toEqual(first.issues);
    expect(first.resolvedIssues).toEqual([]);

    const second: ScanReport = await scanner.scan();
    expect(second.newIssues).toEqual([]);
    expect(second.resolvedIssues).toEqual([]);

    document.body.innerHTML = "";
    const third: ScanReport = await scanner.scan();
    expect(third.newIssues).toEqual([]);
    expect(third.resolvedIssues).toEqual(second.issues);
  });
});
