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
  describeElement,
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
  vi.spyOn(console, "warn").mockImplementation(collect);
  vi.spyOn(console, "groupEnd").mockImplementation((): void => {
    void 0;
  });
  return lines;
};

const referenceIssue = async (html: string): Promise<AccessibilityIssue> => {
  document.body.innerHTML = html;
  const scanner: AccessibilityScanner = new AccessibilityScanner({
    autoFix: false,
    logResults: false,
  });
  const report: ScanReport = await scanner.scan();
  return report.issues.find((issue: AccessibilityIssue): boolean =>
    issue.message.includes("missing-label"),
  )!;
};

describe("describeElement", (): void => {
  it("prints the opening tag with its attributes", (): void => {
    document.body.innerHTML =
      '<a id="x" class="social link" href="/about" hidden>About</a>';
    expect(describeElement(document.getElementById("x")!)).toBe(
      '<a id="x" class="social link" href="/about" hidden>',
    );
  });

  it("truncates a very long opening tag", (): void => {
    const el: HTMLElement = document.createElement("a");
    el.setAttribute("href", "x".repeat(1000));
    const description: string = describeElement(el);
    expect(description.length).toBe(243);
    expect(description.endsWith("...")).toBe(true);
  });
});

describe("broken ARIA reference on a hidden element", (): void => {
  it("is reported as minor with a note when the element is hidden", async (): Promise<void> => {
    const issue: AccessibilityIssue = await referenceIssue(
      '<div aria-hidden="true"><div role="dialog" aria-labelledby="missing-label">x</div></div>',
    );
    expect(issue.severity).toBe("Minor");
    expect(issue.recommendation).toContain(
      "hidden from assistive technology right now",
    );
  });

  it("keeps its full severity when the element is exposed", async (): Promise<void> => {
    const issue: AccessibilityIssue = await referenceIssue(
      '<div role="dialog" aria-labelledby="missing-label">x</div>',
    );
    expect(issue.severity).not.toBe("Minor");
    expect(issue.recommendation).not.toContain(
      "hidden from assistive technology right now",
    );
  });
});

describe("rescans of a page that keeps mutating", (): void => {
  it("stays silent after the first rescan that found no change", async (): Promise<void> => {
    document.body.innerHTML =
      '<button id="old" aria-labelledby="missing-old">Old</button>';
    const lines: string[][] = captureConsole();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: true,
      mutationDebounceMs: 20,
    });
    await scanner.scan();
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });

    lines.length = 0;
    document.body.appendChild(document.createElement("div"));
    await waitFor(400);
    expect(reports.length).toBe(1);
    expect(lines.length).toBeGreaterThan(0);

    lines.length = 0;
    document.body.appendChild(document.createElement("div"));
    await waitFor(400);
    expect(reports.length).toBe(2);
    expect(lines).toEqual([]);

    const added: HTMLElement = document.createElement("span");
    added.setAttribute("aria-describedby", "missing-new");
    document.body.appendChild(added);
    await waitFor(800);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(3);
    expect(reports[2].newIssues.length).toBe(1);
    expect(
      lines.some((line: string[]): boolean => line[0].includes("[Rescan]")),
    ).toBe(true);
  });

  it("rescans within the maximum wait while mutations never stop", async (): Promise<void> => {
    document.body.innerHTML = "<p>content</p>";
    captureConsole();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 100,
    });
    await scanner.scan();
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    const ticker: ReturnType<typeof setInterval> = setInterval((): void => {
      document.body.appendChild(document.createElement("i"));
    }, 30);
    await waitFor(900);
    clearInterval(ticker);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBeGreaterThan(0);
  });
});
