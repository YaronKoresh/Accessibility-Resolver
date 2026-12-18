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

import { AccessibilityScanner, type ScanReport } from "../src/core/scanner";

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
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const waitFor = (ms: number): Promise<void> =>
  new Promise((resolve: () => void): void => {
    setTimeout(resolve, ms);
  });

const captureConsole = (): string[][] => {
  const lines: string[][] = [];
  const collect = (...args: unknown[]): void => {
    lines.push(args.map(String));
  };
  vi.spyOn(console, "log").mockImplementation(collect);
  vi.spyOn(console, "groupCollapsed").mockImplementation(collect);
  vi.spyOn(console, "groupEnd").mockImplementation((): void => {
    void 0;
  });
  vi.spyOn(console, "warn").mockImplementation((): void => {
    void 0;
  });
  return lines;
};

const linesWith = (lines: string[][], text: string): string[][] =>
  lines.filter((line: string[]): boolean => line[0].includes(text));

const rescanAfter = async (
  change: () => void,
): Promise<{ lines: string[][]; first: ScanReport; next: ScanReport }> => {
  document.body.innerHTML =
    '<button id="old" aria-labelledby="missing-old">Old</button>';
  const lines: string[][] = captureConsole();
  const scanner: AccessibilityScanner = new AccessibilityScanner({
    autoFix: false,
    logResults: true,
    mutationDebounceMs: 20,
  });
  const first: ScanReport = await scanner.scan();
  const reports: ScanReport[] = [];
  scanner.setupMutationObserver((report: ScanReport): void => {
    reports.push(report);
  });
  lines.length = 0;
  change();
  await waitFor(500);
  scanner.disconnectMutationObserver();
  expect(reports.length).toBe(1);
  return { lines, first, next: reports[0] };
};

describe("scanner rescan console report", (): void => {
  it("prints the full report for a direct scan", async (): Promise<void> => {
    document.body.innerHTML =
      '<button id="old" aria-labelledby="missing-old">Old</button>';
    const lines: string[][] = captureConsole();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: true,
    });
    await scanner.scan();
    lines.length = 0;
    await scanner.scan();

    expect(linesWith(lines, "Accessibility Scan Report").length).toBe(1);
    expect(linesWith(lines, "Issues Found").length).toBe(1);
    expect(linesWith(lines, "[Rescan]").length).toBe(0);
    expect(linesWith(lines, "missing-old").length).toBeGreaterThan(0);
  });

  it("prints the full current state after a DOM change", async (): Promise<void> => {
    const { lines, first, next } = await rescanAfter((): void => {
      const added: HTMLElement = document.createElement("span");
      added.setAttribute("aria-describedby", "missing-new");
      document.body.appendChild(added);
    });

    expect(next.newIssues.length).toBe(1);
    expect(next.resolvedIssues).toEqual([]);
    expect(next.totalIssues).toBe(first.totalIssues + 1);

    const header: string[][] = linesWith(lines, "[Rescan]");
    expect(header.length).toBe(1);
    expect(header[0][0]).toContain(
      "[Rescan] Changes since the previous scan: 1 new open, 0 newly fixed, 0 resolved.",
    );
    expect(linesWith(lines, "Accessibility Scan Report").length).toBe(1);
    expect(linesWith(lines, "Issues Found").length).toBe(1);
    expect(linesWith(lines, "missing-new").length).toBeGreaterThan(0);
    expect(linesWith(lines, "missing-old").length).toBeGreaterThan(0);
  });

  it("prints the full current state when nothing changed", async (): Promise<void> => {
    const { lines, first, next } = await rescanAfter((): void => {
      document.body.appendChild(document.createElement("div"));
    });

    expect(next.newIssues).toEqual([]);
    expect(next.resolvedIssues).toEqual([]);

    const header: string[][] = linesWith(lines, "[Rescan]");
    expect(header.length).toBe(1);
    expect(header[0][0]).toContain(
      "[Rescan] No change since the previous scan",
    );
    expect(first.totalIssues).toBeGreaterThan(0);
    expect(linesWith(lines, "Accessibility Scan Report").length).toBe(0);
    expect(linesWith(lines, "still failing").length).toBe(0);
  });

  it("counts resolved issues after a DOM change", async (): Promise<void> => {
    const { lines, next } = await rescanAfter((): void => {
      document.getElementById("old")!.removeAttribute("aria-labelledby");
    });

    expect(next.resolvedIssues.length).toBe(1);
    expect(next.newIssues).toEqual([]);
    expect(linesWith(lines, "[Rescan]")[0][0]).toContain(
      "[Rescan] Changes since the previous scan: 0 new open, 0 newly fixed, 1 resolved.",
    );
    expect(linesWith(lines, "missing-old").length).toBe(0);
  });

  it("does not count issues fixed by the previous scan as resolved", async (): Promise<void> => {
    document.head.innerHTML = "<style>a { outline: none; }</style>";
    document.body.innerHTML =
      '<a href="#">x</a><button id="old" aria-labelledby="missing-old">Old</button>';
    const lines: string[][] = captureConsole();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: true,
      mutationDebounceMs: 20,
    });
    const first: ScanReport = await scanner.scan();
    expect(first.autoFixedCount).toBeGreaterThan(0);
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    lines.length = 0;
    document.body.appendChild(document.createElement("div"));
    await waitFor(500);
    scanner.disconnectMutationObserver();

    expect(reports.length).toBe(1);
    expect(reports[0].newIssues).toEqual([]);
    expect(reports[0].resolvedIssues).toEqual([]);
    expect(reports[0].unresolvedCount).toBe(first.unresolvedCount);
    expect(linesWith(lines, "[Rescan]")[0][0]).toContain(
      "[Rescan] No change since the previous scan",
    );
  });

  it("notes issues that the rescan fixed and keeps them out of the counts", async (): Promise<void> => {
    document.head.innerHTML = "<style>a { outline: none; }</style>";
    document.body.innerHTML =
      '<button id="old" aria-labelledby="missing-old">Old</button>';
    const lines: string[][] = captureConsole();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFixTargetSize: false,
      logResults: true,
      mutationDebounceMs: 20,
    });
    await scanner.scan();
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    lines.length = 0;
    const link: HTMLAnchorElement = document.createElement("a");
    link.href = "#";
    link.textContent = "x";
    document.body.appendChild(link);
    await waitFor(500);
    scanner.disconnectMutationObserver();

    const next: ScanReport = reports[0];
    const fixed: number = next.newIssues.filter(
      (issue: ScanReport["issues"][number]): boolean =>
        issue.isAutofixed === true,
    ).length;
    const open: number = next.newIssues.length - fixed;
    expect(fixed).toBeGreaterThan(0);
    expect(linesWith(lines, "[Rescan]")[0][0]).toContain(
      `[Rescan] Changes since the previous scan: ${open} new open, ${fixed} newly fixed, 0 resolved.`,
    );
  });
});
