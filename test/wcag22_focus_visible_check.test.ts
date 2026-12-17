import { JSDOM } from "jsdom";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { AccessibilityScanner, type ScanReport } from "../src/core/scanner";
import { setFocusProbeEnabled } from "../src/rules/focus-probe";
import {
  autoFixWCAG22Results,
  checkFocusVisible,
  getWCAG22Summary,
  runWCAG22Checks,
  type WCAG22CheckResult,
} from "../src/rules/wcag22";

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

beforeEach((): void => {
  setFocusProbeEnabled(true);
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const page = (css: string, html: string): HTMLElement => {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = html;
  return document.getElementById("target")!;
};

const BUTTON = "<button id='target' class='b'>Go</button>" as const;

const byGuideline = (
  results: WCAG22CheckResult[],
  guideline: string,
): WCAG22CheckResult[] =>
  results.filter(
    (result: WCAG22CheckResult): boolean => result.wcagGuideline === guideline,
  );

describe("checkFocusVisible", (): void => {
  it("passes an untouched button and reports 2.4.7 at level AA", (): void => {
    const result: WCAG22CheckResult = checkFocusVisible(page("", BUTTON));
    expect(result.passed).toBe(true);
    expect(result.wcagGuideline).toBe("2.4.7");
    expect(result.wcagLevel).toBe("AA");
    expect(result.criterion).toBe("Focus Visible");
    expect(result.recommendation).toBeUndefined();
  });

  it("fails when a matching rule removes the outline", (): void => {
    const result: WCAG22CheckResult = checkFocusVisible(
      page("button { outline: none; }", BUTTON),
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("removed");
    expect(result.recommendation).toBeTruthy();
  });

  it("fails when a focus rule sets the outline to 0", (): void => {
    expect(
      checkFocusVisible(page("button:focus { outline: 0; }", BUTTON)).passed,
    ).toBe(false);
  });

  it("fails when a focus-visible rule sets outline-width to 0", (): void => {
    expect(
      checkFocusVisible(page(".b:focus-visible { outline-width: 0; }", BUTTON))
        .passed,
    ).toBe(false);
  });

  it("fails when the inline style removes the outline", (): void => {
    expect(
      checkFocusVisible(
        page("", "<button id='target' style='outline: none'>Go</button>"),
      ).passed,
    ).toBe(false);
  });

  it("ignores rules that do not match the element", (): void => {
    expect(
      checkFocusVisible(
        page("a { outline: none; } a:focus { outline: 0; }", BUTTON),
      ).passed,
    ).toBe(true);
  });

  it("passes when a focus rule adds a box-shadow", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button { outline: none; } button:focus { box-shadow: 0 0 0 3px #00f; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
  });

  it("does not accept box-shadow none as a replacement", (): void => {
    expect(
      checkFocusVisible(
        page("button:focus { outline: none; box-shadow: none; }", BUTTON),
      ).passed,
    ).toBe(false);
  });

  it.each([
    "border-color: #00f;",
    "background-color: #ff0;",
    "text-decoration: underline;",
  ])("passes when a focus rule declares %s", (declaration: string): void => {
    expect(
      checkFocusVisible(
        page(`button:focus-visible { outline: none; ${declaration} }`, BUTTON),
      ).passed,
    ).toBe(true);
  });

  it("passes when a focus rule restores a visible outline", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button { outline: none; } .b:focus-visible { outline: 2px solid #00f; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
  });

  it("fails when the inline style overrides a focus outline", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button:focus { outline: 2px solid #00f; }",
          "<button id='target' style='outline-style: none'>Go</button>",
        ),
      ).passed,
    ).toBe(false);
  });

  it("ignores a rule that only applies without keyboard focus", (): void => {
    expect(
      checkFocusVisible(
        page("button:focus:not(:focus-visible) { outline: none; }", BUTTON),
      ).passed,
    ).toBe(true);
  });

  it("reads the styles of the element's shadow root only", (): void => {
    setFocusProbeEnabled(false);
    document.head.innerHTML =
      "<style>button { outline: none; }</style><style>button:focus { background: #ff0; }</style>";
    const removing: CSSStyleSheet = document.styleSheets[0] as CSSStyleSheet;
    const replacing: CSSStyleSheet = document.styleSheets[1] as CSSStyleSheet;
    document.body.innerHTML =
      "<div id='a'></div><div id='b'></div><div id='c'></div>";
    const make = (id: string, sheets: CSSStyleSheet[]): HTMLElement => {
      const root: ShadowRoot = document
        .getElementById(id)!
        .attachShadow({ mode: "open" });
      root.innerHTML = "<button>In</button>";
      Object.defineProperty(root, "styleSheets", { value: sheets });
      return root.querySelector("button")!;
    };
    expect(checkFocusVisible(make("a", [removing])).passed).toBe(false);
    expect(checkFocusVisible(make("b", [removing, replacing])).passed).toBe(
      true,
    );
    expect(checkFocusVisible(make("c", [])).passed).toBe(true);
  });

  it("reads adopted style sheets", (): void => {
    setFocusProbeEnabled(false);
    document.head.innerHTML = "<style>button { outline: none; }</style>";
    const sheet: CSSStyleSheet = document.styleSheets[0] as CSSStyleSheet;
    document.body.innerHTML = "<div id='host'></div>";
    const root: ShadowRoot = document
      .getElementById("host")!
      .attachShadow({ mode: "open" });
    root.innerHTML = "<button>In</button>";
    Object.defineProperty(root, "styleSheets", { value: [] });
    Object.defineProperty(root, "adoptedStyleSheets", { value: [sheet] });
    expect(checkFocusVisible(root.querySelector("button")!).passed).toBe(false);
  });
});

describe("focus visible in runs, summaries and fixes", (): void => {
  it("runs for every interactive element and is counted", (): void => {
    page(
      ".b { outline: none; }",
      "<button id='target' class='b'>Go</button><a href='#x'>Link</a>",
    );
    const results: WCAG22CheckResult[] = runWCAG22Checks(document, false);
    expect(byGuideline(results, "2.4.7")).toHaveLength(2);
    expect(getWCAG22Summary(results).focusVisibleIssues).toBe(1);
  });

  it("fixes an element failing both focus checks once", (): void => {
    const target: HTMLElement = page("button { outline: none; }", BUTTON);
    const results: WCAG22CheckResult[] = autoFixWCAG22Results(
      runWCAG22Checks(document, false),
    );
    expect(byGuideline(results, "2.4.7")[0].isAutofixed).toBe(true);
    expect(byGuideline(results, "2.4.13")[0].isAutofixed).toBe(true);
    expect(target.getAttribute("data-ar-focus-fix")).toBe("true");
    expect(document.querySelectorAll("#ar-focus-appearance-fix")).toHaveLength(
      1,
    );
    expect(checkFocusVisible(target).passed).toBe(true);
  });

  it("leaves a pure 2.4.13 failure alone when includeAAA is false", (): void => {
    const target: HTMLElement = page("", BUTTON);
    const results: WCAG22CheckResult[] = autoFixWCAG22Results(
      runWCAG22Checks(document, false),
      { includeAAA: false },
    );
    expect(byGuideline(results, "2.4.7")[0].passed).toBe(true);
    expect(byGuideline(results, "2.4.13")[0].passed).toBe(false);
    expect(byGuideline(results, "2.4.13")[0].isAutofixed).toBeUndefined();
    expect(target.hasAttribute("data-ar-focus-fix")).toBe(false);
    expect(document.getElementById("ar-focus-appearance-fix")).toBeNull();

    autoFixWCAG22Results(results, { includeAAA: true });
    expect(byGuideline(results, "2.4.13")[0].isAutofixed).toBe(true);
    expect(target.getAttribute("data-ar-focus-fix")).toBe("true");
  });

  it("skips the target size fix when targetSize is false", (): void => {
    const target: HTMLElement = page("", BUTTON);
    const results: WCAG22CheckResult[] = autoFixWCAG22Results(
      runWCAG22Checks(document, false),
      { targetSize: false },
    );
    expect(byGuideline(results, "2.5.8")[0].isAutofixed).toBeUndefined();
    expect(target.getAttribute("style")).toBeNull();
  });
});

describe("scanner focus and target size fix options", (): void => {
  beforeEach(mockLayout);

  const scan = async (
    options: { autoFixAAA?: boolean; autoFixTargetSize?: boolean } = {},
  ): Promise<ScanReport> =>
    new AccessibilityScanner({
      checkPage: false,
      logResults: false,
      ...options,
    }).scan();

  it("fixes 2.4.7 failures and leaves pure 2.4.13 failures untouched with autoFixAAA false", async (): Promise<void> => {
    document.head.innerHTML = "<style>.bare { outline: none; }</style>";
    document.body.innerHTML =
      "<button id='bare' class='bare'>Go</button><button id='plain'>Next</button>";
    const report: ScanReport = await scan({ autoFixAAA: false });
    const bare: HTMLElement = document.getElementById("bare")!;
    const plain: HTMLElement = document.getElementById("plain")!;

    expect(bare.getAttribute("data-ar-focus-fix")).toBe("true");
    expect(plain.hasAttribute("data-ar-focus-fix")).toBe(false);
    const open = report.issues.filter((issue): boolean => !issue.isAutofixed);
    expect(open).toHaveLength(1);
    expect(open[0].element).toBe(plain);
    expect(open[0].wcagGuideline).toBe("2.4.13");
    expect(open[0].severity).toBe("Minor");
    expect(report.byLevel.AAA).toHaveLength(2);
    expect(plain.style.minWidth).toBe("24px");
  });

  it("injects nothing when only 2.4.13 fails", async (): Promise<void> => {
    document.body.innerHTML = "<button id='plain'>Next</button>";
    const report: ScanReport = await scan({ autoFixAAA: false });
    expect(report.unresolvedCount).toBe(1);
    expect(
      document.getElementById("plain")!.hasAttribute("data-ar-focus-fix"),
    ).toBe(false);
    expect(document.getElementById("ar-focus-appearance-fix")).toBeNull();
  });

  it("fixes pure 2.4.13 failures with autoFixAAA", async (): Promise<void> => {
    document.body.innerHTML = "<button id='plain'>Next</button>";
    const report: ScanReport = await scan({ autoFixAAA: true });
    expect(report.unresolvedCount).toBe(0);
    expect(
      document.getElementById("plain")!.getAttribute("data-ar-focus-fix"),
    ).toBe("true");
    expect(document.getElementById("ar-focus-appearance-fix")).not.toBeNull();
  });

  it("leaves sizes untouched but still fixes focus with autoFixTargetSize false", async (): Promise<void> => {
    document.head.innerHTML = "<style>button { outline: none; }</style>";
    document.body.innerHTML =
      "<button id='bare'>Go</button><button id='other'>Next</button>";
    const report: ScanReport = await scan({ autoFixTargetSize: false });
    const bare: HTMLElement = document.getElementById("bare")!;
    expect(bare.getAttribute("style")).toBeNull();
    expect(bare.getAttribute("data-ar-focus-fix")).toBe("true");
    const open = report.issues.filter((issue): boolean => !issue.isAutofixed);
    expect(open).toHaveLength(2);
    expect(
      open.every((issue): boolean => issue.wcagGuideline === "2.5.8"),
    ).toBe(true);
  });

  it("prints the focus visible count in the summary", async (): Promise<void> => {
    document.head.innerHTML = "<style>button { outline: none; }</style>";
    document.body.innerHTML = "<button id='bare'>Go</button>";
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
    await new AccessibilityScanner({
      checkPage: false,
      logResults: true,
    }).scan();
    vi.restoreAllMocks();
    expect(lines).toContain("  - Focus Visible (2.4.7) issues: 1");
  });
});

describe("checkFocusVisible with indicators drawn elsewhere", (): void => {
  it("passes when an ancestor draws the indicator with :focus-within", (): void => {
    const input: HTMLElement = page(
      ".field input { outline: none; } .field:focus-within { border-color: blue; box-shadow: 0 0 0 2px blue; }",
      "<div class='field'><input id='target'></div>",
    );
    expect(checkFocusVisible(input).passed).toBe(true);
  });

  it("ignores a :focus-within rule for an unrelated wrapper", (): void => {
    const input: HTMLElement = page(
      ".field input { outline: none; } .other:focus-within { box-shadow: 0 0 0 2px blue; }",
      "<div class='field'><input id='target'></div><div class='other'></div>",
    );
    expect(checkFocusVisible(input).passed).toBe(false);
  });

  it("passes when a sibling draws the indicator", (): void => {
    const input: HTMLElement = page(
      ".cb input { outline: none; } .cb input:focus + span { box-shadow: 0 0 0 2px blue; }",
      "<label class='cb'><input id='target' type='checkbox'><span></span></label>",
    );
    expect(checkFocusVisible(input).passed).toBe(true);
  });

  it("fails when the sibling the rule styles does not exist", (): void => {
    const input: HTMLElement = page(
      ".cb input { outline: none; } .cb input:focus + span { box-shadow: 0 0 0 2px blue; }",
      "<label class='cb'><input id='target' type='checkbox'><em></em></label>",
    );
    expect(checkFocusVisible(input).passed).toBe(false);
  });

  it("passes when a later sibling or a descendant draws the indicator", (): void => {
    expect(
      checkFocusVisible(
        page(
          "input { outline: none; } input:focus-visible ~ .ring { border: 2px solid blue; }",
          "<p><input id='target'><i></i><b class='ring'></b></p>",
        ),
      ).passed,
    ).toBe(true);
    expect(
      checkFocusVisible(
        page(
          "button { outline: none; } button:focus-visible > .ring { outline: 2px solid blue; }",
          "<button id='target'><span class='ring'></span></button>",
        ),
      ).passed,
    ).toBe(true);
  });

  it("passes when a pseudo-element of the target draws the indicator", (): void => {
    const result: WCAG22CheckResult = checkFocusVisible(
      page(
        "button { outline: none; } button:focus-visible::after { content: ''; position: absolute; inset: -3px; border: 2px solid blue; }",
        BUTTON,
      ),
    );
    expect(result.passed).toBe(true);
  });

  it("does not accept a pseudo-element rule without a focus pseudo-class", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button { outline: none; } button::after { border: 2px solid blue; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(false);
  });

  it("does not modify an element whose indicator is drawn elsewhere", async (): Promise<void> => {
    document.head.innerHTML =
      "<style>.cb input { outline: none; } .cb input:focus + span { box-shadow: 0 0 0 2px blue; }</style>";
    document.body.innerHTML =
      "<label class='cb'><input id='target' type='checkbox'><span></span></label>";
    const report: ScanReport = await new AccessibilityScanner({
      checkPage: false,
      autoFixAAA: false,
      logResults: false,
    }).scan();
    expect(
      report.issues.filter(
        (issue: ScanReport["issues"][number]): boolean =>
          issue.wcagGuideline === "2.4.7",
      ),
    ).toEqual([]);
    expect(
      document.getElementById("target")!.hasAttribute("data-ar-focus-fix"),
    ).toBe(false);
  });
});

describe("checkFocusVisible cascade", (): void => {
  it("lets a more specific focus rule beat a later reset", (): void => {
    expect(
      checkFocusVisible(
        page(
          "a:focus-visible { outline: 2px solid blue; } *:focus { outline: none; }",
          "<a id='target' href='#'>x</a>",
        ),
      ).passed,
    ).toBe(true);
    expect(
      checkFocusVisible(
        page(
          "#target:focus-visible { outline: 2px solid blue; } button:focus { outline: none; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
  });

  it("lets a more specific base rule beat a later reset", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button.b { outline: 2px solid blue; } button { outline: none; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
  });

  it("lets a more specific suppression beat a later focus rule", (): void => {
    expect(
      checkFocusVisible(
        page(
          "#target.b { outline: none; } button:focus { outline: 2px solid blue; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(false);
  });

  it("uses source order for equal specificity and ignores :where()", (): void => {
    expect(
      checkFocusVisible(
        page(
          ".b:focus { outline: 2px solid blue; } button:focus { outline: none; } :where(#target):focus { outline: none; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
    expect(
      checkFocusVisible(
        page(
          ".b:focus { outline: 2px solid blue; } button:is(.b, #nope) { outline: none; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(false);
  });

  it("keeps !important above specificity", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button { outline: none !important; } #target:focus { outline: 2px solid blue; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(false);
  });
});

describe("checkFocusVisible with custom properties", (): void => {
  it("treats an outline given as a custom property as visible", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button { outline: none; } button:focus-visible { outline: var(--focus-ring); }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
    expect(
      checkFocusVisible(
        page(
          "button { outline: 0; } button:focus-visible { outline: var(--focus-ring); }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
  });

  it("treats an outline-style given as a custom property as visible", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button { outline-style: none; } button:focus { outline-style: var(--ring-style); }",
          BUTTON,
        ),
      ).passed,
    ).toBe(true);
  });

  it("still fails when the custom property outline is reset afterwards", (): void => {
    expect(
      checkFocusVisible(
        page(
          "button:focus { outline: var(--focus-ring); } button:focus { outline: none; }",
          BUTTON,
        ),
      ).passed,
    ).toBe(false);
  });
});
