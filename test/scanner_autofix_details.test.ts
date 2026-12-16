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
  applyStylesAndLog,
  clearIssues,
  exportIssues,
  getIssues,
  type ScanReport,
  setAttributeAndLog,
} from "../src/core/scanner";
import { autoFixWCAG22Results, runWCAG22Checks } from "../src/rules/wcag22";
import {
  type AccessibilityIssue,
  type AutoFixChange,
  captureElementFix,
  formatAutoFixChange,
} from "../src/utils";

import { mockLayout } from "./layout_support";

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
    lines.push(["<groupEnd>"]);
  });
  vi.spyOn(console, "warn").mockImplementation((): void => {
    void 0;
  });
  return lines;
};

const autoFixedGroup = (lines: string[][]): string[] => {
  const start: number = lines.findIndex(
    (line: string[]): boolean =>
      line[0].includes("Auto-Fixed:") && line[0].startsWith("%c Auto-Fixed"),
  );
  if (start === -1) return [];
  const end: number = lines.findIndex(
    (line: string[], index: number): boolean =>
      index > start && line[0] === "<groupEnd>",
  );
  return lines.slice(start, end).map((line: string[]): string => line[0]);
};

const issueFor = (
  report: ScanReport,
  id: string,
  guideline: string,
): AccessibilityIssue =>
  report.issues.find(
    (issue: AccessibilityIssue): boolean =>
      issue.element?.id === id && issue.wcagGuideline === guideline,
  )!;

const buildPage = (): void => {
  document.body.innerHTML =
    '<button id="small-button">Go</button><button id="next-button">Next</button>';
};

beforeEach(mockLayout);

describe("auto-fix change records", (): void => {
  it("records the inline styles added by the target size fix", async (): Promise<void> => {
    buildPage();
    const report: ScanReport = await new AccessibilityScanner({
      logResults: false,
    }).scan();
    const issue: AccessibilityIssue = issueFor(report, "small-button", "2.5.8");
    expect(issue.isAutofixed).toBe(true);
    expect(issue.fix?.changes).toEqual([
      { kind: "style", name: "min-width", before: null, after: "24px" },
      { kind: "style", name: "min-height", before: null, after: "24px" },
    ]);
  });

  it("records the previous value of a style the target size fix overwrites", async (): Promise<void> => {
    buildPage();
    const button: HTMLElement = document.getElementById("small-button")!;
    button.style.minWidth = "10px";
    button.style.color = "red";
    const report: ScanReport = await new AccessibilityScanner({
      logResults: false,
    }).scan();
    expect(issueFor(report, "small-button", "2.5.8").fix?.changes).toEqual([
      { kind: "style", name: "min-width", before: "10px", after: "24px" },
      { kind: "style", name: "min-height", before: null, after: "24px" },
    ]);
  });

  it("records the attribute and the injected style of the focus fix", async (): Promise<void> => {
    buildPage();
    const report: ScanReport = await new AccessibilityScanner({
      logResults: false,
      autoFixAAA: true,
    }).scan();
    const first: AccessibilityIssue = issueFor(
      report,
      "small-button",
      "2.4.13",
    );
    const second: AccessibilityIssue = issueFor(
      report,
      "next-button",
      "2.4.13",
    );
    expect(first.fix?.changes).toEqual([
      {
        kind: "attribute",
        name: "data-ar-focus-fix",
        before: null,
        after: "true",
      },
      {
        kind: "other",
        name: "style#ar-focus-appearance-fix",
        before: null,
        after: "added to document head",
      },
    ]);
    expect(second.fix?.changes).toEqual([
      {
        kind: "attribute",
        name: "data-ar-focus-fix",
        before: null,
        after: "true",
      },
    ]);
  });

  it("records the style added to a shadow root by the focus fix", async (): Promise<void> => {
    const host: HTMLElement = document.createElement("div");
    const shadow: ShadowRoot = host.attachShadow({ mode: "open" });
    shadow.innerHTML = "<button id='inner'>Go</button>";
    document.body.appendChild(host);
    const report: ScanReport = await new AccessibilityScanner({
      logResults: false,
      autoFixAAA: true,
    }).scan();
    expect(issueFor(report, "inner", "2.4.13").fix?.changes).toEqual([
      {
        kind: "attribute",
        name: "data-ar-focus-fix",
        before: null,
        after: "true",
      },
      {
        kind: "other",
        name: "style#ar-focus-appearance-fix",
        before: null,
        after: "added to the shadow root of the element",
      },
    ]);
  });

  it("gives open issues no fix and lists the fixed ones in autoFixedIssues", async (): Promise<void> => {
    buildPage();
    const report: ScanReport = await new AccessibilityScanner({
      logResults: false,
    }).scan();
    expect(report.autoFixedIssues).toHaveLength(report.autoFixedCount);
    expect(report.autoFixedIssues).toEqual(
      report.issues.filter(
        (issue: AccessibilityIssue): boolean => issue.isAutofixed,
      ),
    );
    for (const issue of report.issues) {
      expect(issue.fix !== undefined).toBe(issue.isAutofixed);
    }
    const unfixed: ScanReport = await new AccessibilityScanner({
      logResults: false,
      autoFix: false,
    }).scan();
    expect(unfixed.autoFixedIssues).toEqual([]);
  });

  it("carries serialisable fix data through getIssues and exportIssues", async (): Promise<void> => {
    buildPage();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: false,
    });
    const report: ScanReport = await scanner.scan();
    const expected: (AccessibilityIssue["fix"] | undefined)[] =
      report.issues.map(
        (issue: AccessibilityIssue): AccessibilityIssue["fix"] => issue.fix,
      );
    expect(expected.filter(Boolean).length).toBeGreaterThan(0);
    for (const list of [scanner.getIssues(), getIssues(), exportIssues()]) {
      const fixes: (AccessibilityIssue["fix"] | undefined)[] = list.map(
        (issue: AccessibilityIssue): AccessibilityIssue["fix"] => issue.fix,
      );
      expect(JSON.parse(JSON.stringify(fixes))).toEqual(
        JSON.parse(JSON.stringify(expected)),
      );
    }
  });

  it("sets the fix on the results of autoFixWCAG22Results", (): void => {
    buildPage();
    const results: ReturnType<typeof runWCAG22Checks> = runWCAG22Checks(
      document,
      false,
    );
    autoFixWCAG22Results(results);
    for (const result of results) {
      expect(result.fix !== undefined).toBe(result.isAutofixed === true);
    }
  });
});

describe("auto-fix helper change records", (): void => {
  it("records what setAttributeAndLog changed", (): void => {
    clearIssues();
    document.body.innerHTML = '<img id="pic" alt="old" />';
    const image: HTMLElement = document.getElementById("pic")!;
    setAttributeAndLog(
      image,
      "alt",
      "",
      "Minor",
      "m",
      "r",
      "Perceivable",
      "1.1.1",
    );
    setAttributeAndLog(
      image,
      "role",
      "presentation",
      "Minor",
      "m",
      "r",
      "Perceivable",
      "1.1.1",
    );
    const issues: AccessibilityIssue[] = getIssues();
    expect(issues[0].fix?.changes).toEqual([
      { kind: "attribute", name: "alt", before: "old", after: "" },
    ]);
    expect(issues[1].fix?.changes).toEqual([
      { kind: "attribute", name: "role", before: null, after: "presentation" },
    ]);
    clearIssues();
  });

  it("records what applyStylesAndLog changed", (): void => {
    clearIssues();
    document.body.innerHTML = '<p id="text" style="color: red">t</p>';
    const text: HTMLElement = document.getElementById("text")!;
    applyStylesAndLog(
      text,
      { color: "black", "background-color": "white" },
      "Moderate",
      "m",
      "r",
      "Perceivable",
      "1.4.3",
      "AA",
    );
    expect(getIssues()[0].fix?.changes).toEqual([
      { kind: "style", name: "color", before: "red", after: "black" },
      { kind: "style", name: "background-color", before: null, after: "white" },
    ]);
    clearIssues();
  });

  it("captures removed attributes, class changes and removed styles", (): void => {
    document.body.innerHTML =
      '<div id="box" class="a" aria-labelledby="gone" style="color: red"></div>';
    const box: HTMLElement = document.getElementById("box")!;
    const changes: AutoFixChange[] = captureElementFix(box, (): void => {
      box.removeAttribute("aria-labelledby");
      box.classList.add("b");
      box.style.removeProperty("color");
    }).changes;
    expect(changes).toEqual([
      { kind: "class", name: "class", before: "a", after: "a b" },
      {
        kind: "attribute",
        name: "aria-labelledby",
        before: "gone",
        after: null,
      },
      { kind: "style", name: "color", before: "red", after: null },
    ]);
    expect(changes.map(formatAutoFixChange)).toEqual([
      'class class: "a" -> "a b"',
      'attribute aria-labelledby: "gone" -> (none)',
      "style color: red -> (none)",
    ]);
  });
});

describe("auto-fix console report", (): void => {
  it("lists every fix with message, criterion and changes in a collapsed group", async (): Promise<void> => {
    buildPage();
    const lines: string[][] = captureConsole();
    const report: ScanReport = await new AccessibilityScanner({
      logResults: true,
      autoFixAAA: true,
    }).scan();
    const group: string[] = autoFixedGroup(lines);
    expect(report.autoFixedCount).toBe(4);
    expect(group[0]).toBe("%c Auto-Fixed: 4 ");
    const sizeIssue: AccessibilityIssue = issueFor(
      report,
      "small-button",
      "2.5.8",
    );
    expect(group).toContain(`%cFound: %c${sizeIssue.message}`);
    expect(group).toContain("%cWCAG: %c2.5.8 (AA)");
    expect(group).toContain("%cWCAG: %c2.4.13 (AAA)");
    expect(group).toContain("  style min-width: (none) -> 24px");
    expect(group).toContain("  style min-height: (none) -> 24px");
    expect(group).toContain('  attribute data-ar-focus-fix: (none) -> "true"');
    expect(group).toContain(
      "  other style#ar-focus-appearance-fix: (none) -> added to document head",
    );
    expect(
      group.filter((line: string): boolean => line === "%cElement:"),
    ).toHaveLength(4);
  });

  it("prints no group when nothing was fixed", async (): Promise<void> => {
    buildPage();
    const lines: string[][] = captureConsole();
    await new AccessibilityScanner({ logResults: true, autoFix: false }).scan();
    expect(autoFixedGroup(lines)).toEqual([]);
  });

  it("lists earlier and newly fixed issues on a rescan", async (): Promise<void> => {
    buildPage();
    const lines: string[][] = captureConsole();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: true,
      mutationDebounceMs: 20,
    });
    await scanner.scan();
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    lines.length = 0;
    const added: HTMLElement = document.createElement("button");
    added.id = "added-button";
    added.textContent = "New";
    document.body.appendChild(added);
    await waitFor(500);
    scanner.disconnectMutationObserver();
    expect(reports).toHaveLength(1);
    const newlyFixed: AccessibilityIssue[] = reports[0].newIssues.filter(
      (issue: AccessibilityIssue): boolean => issue.isAutofixed,
    );
    expect(newlyFixed.length).toBeGreaterThan(0);
    expect(
      newlyFixed.every(
        (issue: AccessibilityIssue): boolean => issue.element === added,
      ),
    ).toBe(true);
    const group: string[] = autoFixedGroup(lines);
    const listed: number = Number(/Auto-Fixed: (\d+)/.exec(group[0])![1]);
    expect(listed).toBeGreaterThan(newlyFixed.length);
    expect(group).toContain("  style min-width: (none) -> 24px");
  });
});
