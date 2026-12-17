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
  applyStylesAndLog,
  clearIssues,
  exportIssues,
  getIssues,
  type ScanReport,
} from "../src/core/scanner";
import type { WCAG22CheckResult } from "../src/rules/wcag22";
import type { AccessibilityIssue, AutoFixChange } from "../src/utils";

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

afterEach((): void => {
  vi.restoreAllMocks();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  clearIssues();
});

const FIX_STYLE_ID = "ar-focus-appearance-fix" as const;
const STYLE_CHANGE: AutoFixChange = {
  kind: "other",
  name: `style#${FIX_STYLE_ID}`,
  before: null,
  after: "added to document head",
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

const scanFocusOnly = (root?: Document): Promise<ScanReport> =>
  new AccessibilityScanner({
    logResults: false,
    autoFixAAA: true,
    autoFixTargetSize: false,
  }).scan(root);

describe("focus fix verification", (): void => {
  it("undoes the fix on an element that still fails and records the style on the first fixed one", async (): Promise<void> => {
    document.body.innerHTML =
      '<button id="locked" style="outline:none !important; box-shadow:none !important; background-color:#fff">x</button><button id="light" style="background-color:#ffffff">y</button>';
    const report: ScanReport = await scanFocusOnly();

    const locked: AccessibilityIssue = issueFor(report, "locked", "2.4.13");
    expect(locked.isAutofixed).toBe(false);
    expect(locked.fix).toBeUndefined();
    expect(
      document.getElementById("locked")?.hasAttribute("data-ar-focus-fix"),
    ).toBe(false);

    const light: AccessibilityIssue = issueFor(report, "light", "2.4.13");
    expect(light.isAutofixed).toBe(true);
    expect(light.fix?.changes).toEqual([
      {
        kind: "attribute",
        name: "data-ar-focus-fix",
        before: null,
        after: "true",
      },
      STYLE_CHANGE,
    ]);
    expect(document.getElementById(FIX_STYLE_ID)).not.toBeNull();
  });

  it("removes the injected style when no element keeps the fix", async (): Promise<void> => {
    document.body.innerHTML =
      '<button id="locked" style="outline:none !important; box-shadow:none !important; background-color:#fff">x</button>';
    const report: ScanReport = await scanFocusOnly();

    expect(issueFor(report, "locked", "2.4.13").isAutofixed).toBe(false);
    expect(document.getElementById(FIX_STYLE_ID)).toBeNull();
  });

  it("picks a light or dark indicator that contrasts with the area behind the outline", async (): Promise<void> => {
    document.body.innerHTML =
      '<div style="background-color:#0056b3"><button id="blue">x</button></div><div style="background-color:#343434"><button id="dark">y</button></div><div style="background-color:#ffffff"><button id="plain">z</button></div>';
    const report: ScanReport = await scanFocusOnly();

    for (const id of ["blue", "dark", "plain"]) {
      expect(issueFor(report, id, "2.4.13").isAutofixed).toBe(true);
    }
    expect(
      document.getElementById("blue")?.getAttribute("data-ar-focus-fix"),
    ).not.toBe("true");
    expect(
      document.getElementById("dark")?.getAttribute("data-ar-focus-fix"),
    ).toBe("light");
    expect(
      document.getElementById("plain")?.getAttribute("data-ar-focus-fix"),
    ).toBe("true");
  });

  it("does not report a fix that inline !important styles defeat", async (): Promise<void> => {
    document.body.innerHTML =
      '<button id="locked" style="outline:none !important; box-shadow:none !important; background-color:#fff">x</button>';
    const report: ScanReport = await scanFocusOnly();

    for (const guideline of ["2.4.7", "2.4.13"]) {
      const issue: AccessibilityIssue = issueFor(report, "locked", guideline);
      expect(issue.isAutofixed).toBe(false);
      expect(issue.fix).toBeUndefined();
    }
    expect(
      document.getElementById("locked")?.hasAttribute("data-ar-focus-fix"),
    ).toBe(false);
    expect(document.getElementById(FIX_STYLE_ID)).toBeNull();
  });

  it("still fixes an element whose inline outline removal is not important", async (): Promise<void> => {
    document.body.innerHTML =
      '<button id="plain" style="outline:none; background-color:#fff">x</button>';
    const report: ScanReport = await scanFocusOnly();

    expect(issueFor(report, "plain", "2.4.7").isAutofixed).toBe(true);
    expect(issueFor(report, "plain", "2.4.13").isAutofixed).toBe(true);
  });

  it("injects the style into the document that owns the element", async (): Promise<void> => {
    const other: Document = new JSDOM(
      '<!doctype html><html><head><style>button{outline:none}</style></head><body><button id="o" style="background:#fff">x</button></body></html>',
    ).window.document;
    const report: ScanReport = await scanFocusOnly(other);

    const issue: AccessibilityIssue = issueFor(report, "o", "2.4.7");
    expect(issue.isAutofixed).toBe(true);
    expect(issue.fix?.changes).toContainEqual(STYLE_CHANGE);
    expect(other.getElementById(FIX_STYLE_ID)?.parentNode).toBe(other.head);
    expect(document.getElementById(FIX_STYLE_ID)).toBeNull();
  });
});

describe("target size fix verification", (): void => {
  const buildPage = (): void => {
    document.body.innerHTML =
      '<button id="a">x</button><button id="b">y</button>';
  };

  it("leaves the issue open and the element unchanged when the fix has no effect", async (): Promise<void> => {
    mockFixedLayout();
    buildPage();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFixAAA: false,
      logResults: false,
    });
    for (const report of [await scanner.scan(), await scanner.scan()]) {
      const issue: AccessibilityIssue = issueFor(report, "a", "2.5.8");
      expect(issue.isAutofixed).toBe(false);
      expect(issue.fix).toBeUndefined();
      expect(report.autoFixedCount).toBe(0);
    }
    expect(document.body.innerHTML).toBe(
      '<button id="a">x</button><button id="b">y</button>',
    );
  });

  it("restores the previous inline value when the fix has no effect", async (): Promise<void> => {
    mockFixedLayout();
    document.body.innerHTML =
      '<button id="a" style="min-width: 5px;">x</button><button id="b">y</button>';
    await new AccessibilityScanner({ logResults: false }).scan();
    expect(document.getElementById("a")?.getAttribute("style")).toBe(
      "min-width: 5px;",
    );
  });

  it("reports the fix once the target measures 24px", async (): Promise<void> => {
    mockLayout();
    buildPage();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: false,
    });
    const first: ScanReport = await scanner.scan();
    const issue: AccessibilityIssue = issueFor(first, "a", "2.5.8");
    expect(issue.isAutofixed).toBe(true);
    expect(issue.fix?.description).toBe(
      "Set inline styles so the target measures at least 24px in each direction.",
    );
    expect(issue.fix?.changes).toHaveLength(2);

    const second: ScanReport = await scanner.scan();
    expect(
      second.issues.filter(
        (found: AccessibilityIssue): boolean => found.wcagGuideline === "2.5.8",
      ),
    ).toEqual([]);
  });
});

describe("applyStylesAndLog outcome", (): void => {
  const apply = (styles: Record<string, string>): [number, HTMLElement] => {
    const button: HTMLElement = document.createElement("button");
    document.body.appendChild(button);
    return [
      applyStylesAndLog(button, styles, "Minor", "m", "r", "Operable", "2.5.8"),
      button,
    ];
  };

  it("applies camelCase names and !important values", (): void => {
    const [count, button] = apply({
      "min-width": "24px !important",
      minHeight: "24px",
    });
    expect(count).toBe(1);
    expect(button.style.getPropertyValue("min-width")).toBe("24px");
    expect(button.style.getPropertyPriority("min-width")).toBe("important");
    expect(button.style.getPropertyValue("min-height")).toBe("24px");
    const issue: AccessibilityIssue = getIssues()[0];
    expect(issue.isAutofixed).toBe(true);
    expect(issue.fix?.changes).toEqual([
      {
        kind: "style",
        name: "min-width",
        before: null,
        after: "24px !important",
      },
      { kind: "style", name: "min-height", before: null, after: "24px" },
    ]);
  });

  it("logs an open issue when a style cannot be applied", (): void => {
    const [count, button] = apply({ "min-width": "24px", color: "rgb(" });
    expect(count).toBe(0);
    expect(button.style.length).toBe(0);
    const issue: AccessibilityIssue = getIssues()[0];
    expect(issue.isAutofixed).toBe(false);
    expect(issue.fix).toBeUndefined();
  });

  it("counts a value that was already in place as applied", (): void => {
    const button: HTMLElement = document.createElement("button");
    button.style.setProperty("min-width", "24px");
    document.body.appendChild(button);
    expect(
      applyStylesAndLog(
        button,
        { "min-width": "24px" },
        "Minor",
        "m",
        "r",
        "Operable",
        "2.5.8",
      ),
    ).toBe(1);
    expect(getIssues()[0].fix?.changes).toEqual([]);
  });
});

describe("fix record isolation", (): void => {
  it("keeps stored records apart from exported and reported ones", async (): Promise<void> => {
    mockLayout();
    document.body.innerHTML =
      '<button id="a">x</button><button id="b">y</button>';
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: false,
    });
    const report: ScanReport = await scanner.scan();
    const hasFix = (issue: { fix?: unknown }): boolean => Boolean(issue.fix);

    const exported: AccessibilityIssue = exportIssues().find(hasFix)!;
    exported.fix!.description = "tampered";
    exported.fix!.changes.length = 0;
    exported.isAutofixed = false;

    const result: WCAG22CheckResult = report.wcag22Results!.find(hasFix)!;
    result.fix!.changes[0].name = "tampered";

    for (const issue of [
      report.autoFixedIssues[0],
      scanner.getIssues().find(hasFix)!,
      exportIssues().find(hasFix)!,
    ]) {
      expect(issue.isAutofixed).toBe(true);
      expect(issue.fix?.description).not.toBe("tampered");
      expect(issue.fix?.changes).toHaveLength(2);
      expect(issue.fix?.changes[0].name).not.toBe("tampered");
    }
    expect(report.issues).toContain(report.autoFixedIssues[0]);
  });
});
