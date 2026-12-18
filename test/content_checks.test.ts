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

import { AccessibilityScanner, type ScanReport } from "../src/core/scanner";
import {
  checkControlName,
  checkImageAlternative,
  checkTextContrast,
  type ContentCheckResult,
  getAccessibleName,
  runContentChecks,
} from "../src/rules/content";
import type { AccessibilityIssue } from "../src/utils";

import { mockFixedLayout } from "./layout_support";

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
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  mockFixedLayout(40);
});

afterEach((): void => {
  vi.restoreAllMocks();
});

const target = (html: string): HTMLElement => {
  document.body.innerHTML = html;
  return document.getElementById("t")!;
};

const failed = (
  results: ContentCheckResult[],
  guideline: string,
): ContentCheckResult[] =>
  results.filter(
    (result: ContentCheckResult): boolean =>
      !result.passed && result.wcagGuideline === guideline,
  );

describe("getAccessibleName", (): void => {
  it.each([
    ["<button id='t'>Send</button>", "Send"],
    ["<button id='t' aria-label='Close'><i></i></button>", "Close"],
    ["<a id='t' href='#'><img alt='Home page'></a>", "Home page"],
    ["<a id='t' href='#'><svg><title>Search</title></svg></a>", "Search"],
    [
      "<span id='n'>Total</span><button id='t' aria-labelledby='n'></button>",
      "Total",
    ],
    ["<label for='t'>Email</label><input id='t'>", "Email"],
    ["<label>Phone <input id='t'></label>", "Phone"],
    ["<input id='t' type='submit'>", "submit"],
    ["<input id='t' type='button' value='Go'>", "Go"],
    ["<input id='t' placeholder='Search'>", "Search"],
    ["<a id='t' href='#' title='More'></a>", "More"],
    ["<button id='t'><span aria-hidden='true'>x</span></button>", ""],
    ["<button id='t'><span style='display:none'>x</span></button>", ""],
    ["<a id='t' href='#'><img alt=''></a>", ""],
    ["<button id='t' aria-label='  '></button>", ""],
  ])("reads %s", (html: string, name: string): void => {
    expect(getAccessibleName(target(html))).toBe(name);
  });
});

describe("checkImageAlternative", (): void => {
  it("fails an image without alt", (): void => {
    const result: ContentCheckResult = checkImageAlternative(
      target("<img id='t' src='a.png'>"),
    );
    expect(result.passed).toBe(false);
    expect(result.wcagGuideline).toBe("1.1.1");
    expect(result.severity).toBe("Critical");
  });

  it.each([
    "<img id='t' alt='Logo'>",
    "<img id='t' alt=''>",
    "<img id='t' role='presentation'>",
    "<img id='t' aria-label='Logo'>",
    "<div id='t' role='img' aria-label='Chart'></div>",
    "<input id='t' type='image' alt='Search'>",
  ])("passes %s", (html: string): void => {
    expect(checkImageAlternative(target(html)).passed).toBe(true);
  });

  it.each(["<div id='t' role='img'></div>", "<input id='t' type='image'>"])(
    "fails %s",
    (html: string): void => {
      expect(checkImageAlternative(target(html)).passed).toBe(false);
    },
  );
});

describe("checkControlName", (): void => {
  it("fails an icon button and an unlabelled field", (): void => {
    const button: ContentCheckResult = checkControlName(
      target("<button id='t'><i class='icon'></i></button>"),
    );
    expect(button.passed).toBe(false);
    expect(button.wcagGuideline).toBe("4.1.2");
    expect(button.message).toContain("<button>");
    const field: ContentCheckResult = checkControlName(
      target("<input id='t' type='text'>"),
    );
    expect(field.passed).toBe(false);
    expect(field.recommendation).toContain("label");
  });

  it("passes named controls", (): void => {
    expect(
      checkControlName(target("<a id='t' href='#'>Read more</a>")).passed,
    ).toBe(true);
    expect(
      checkControlName(
        target("<div id='t' role='button' aria-label='Menu'></div>"),
      ).passed,
    ).toBe(true);
  });
});

describe("checkTextContrast", (): void => {
  it("fails grey text on white", (): void => {
    const result: ContentCheckResult = checkTextContrast(
      target(
        "<p id='t' style='color:rgb(150, 150, 150);background:rgb(255, 255, 255)'>Text</p>",
      ),
    );
    expect(result.passed).toBe(false);
    expect(result.wcagGuideline).toBe("1.4.3");
    expect(result.message).toContain("2.96:1");
    expect(result.message).toContain("required 4.5:1");
  });

  it("uses the 3:1 minimum for large text", (): void => {
    expect(
      checkTextContrast(
        target(
          "<h1 id='t' style='font-size:32px;color:rgb(150, 150, 150);background:rgb(255, 255, 255)'>Title</h1>",
        ),
      ).message,
    ).toContain("required 3:1");
    expect(
      checkTextContrast(
        target(
          "<h1 id='t' style='font-size:32px;color:rgb(110, 110, 110);background:rgb(255, 255, 255)'>Title</h1>",
        ),
      ).passed,
    ).toBe(true);
  });

  it("reads the background from an ancestor", (): void => {
    expect(
      checkTextContrast(
        target(
          "<div style='background:rgb(0, 0, 0)'><p id='t' style='color:rgb(40, 40, 40)'>Text</p></div>",
        ),
      ).passed,
    ).toBe(false);
  });

  it("blends translucent text over its background", (): void => {
    expect(
      checkTextContrast(
        target(
          "<p id='t' style='color:rgba(0, 0, 0, 0.3);background:rgb(255, 255, 255)'>Text</p>",
        ),
      ).passed,
    ).toBe(false);
  });

  it("fails on a gradient only when every color stop fails", (): void => {
    expect(
      checkTextContrast(
        target(
          "<p id='t' style='color:rgb(255, 255, 255);background-image:linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255))'>Text</p>",
        ),
      ).passed,
    ).toBe(true);
    expect(
      checkTextContrast(
        target(
          "<p id='t' style='color:rgb(255, 255, 255);background-image:linear-gradient(rgb(240, 240, 240), rgb(255, 255, 255))'>Text</p>",
        ),
      ).passed,
    ).toBe(false);
  });

  it("asks for a manual check of text over an image it cannot read", (): void => {
    const result: ContentCheckResult = checkTextContrast(
      target(
        "<p id='t' style='color:rgb(255, 255, 255);background-image:url(hero.jpg)'>Text</p>",
      ),
    );
    expect(result.passed).toBe(false);
    expect(result.severity).toBe("Info");
    expect(result.message).toContain("could not be measured");
  });
});

describe("runContentChecks", (): void => {
  it("skips content that is hidden or disabled", (): void => {
    document.body.innerHTML =
      "<div aria-hidden='true'><img src='a.png'><button></button></div>" +
      "<img src='b.png' style='display:none'>" +
      "<button disabled style='color:rgb(200, 200, 200)'>Off</button>" +
      "<p style='display:none;color:rgb(250, 250, 250)'>Hidden</p>" +
      "<p style='opacity:0;color:rgb(250, 250, 250)'>Faded</p>";
    const results: ContentCheckResult[] = runContentChecks(document);
    expect(failed(results, "1.1.1")).toEqual([]);
    expect(failed(results, "4.1.2")).toEqual([]);
    expect(failed(results, "1.4.3")).toEqual([]);
  });

  it("checks text once on the element that holds it", (): void => {
    document.body.innerHTML =
      "<div style='color:rgb(200, 200, 200)'><p>Pale</p><span></span></div>";
    const contrast: ContentCheckResult[] = failed(
      runContentChecks(document),
      "1.4.3",
    );
    expect(contrast).toHaveLength(1);
    expect(contrast[0].element.tagName).toBe("P");
  });
});

describe("scanner reports content issues", (): void => {
  it("adds them with their level and WCAG version", async (): Promise<void> => {
    document.body.innerHTML =
      "<img src='a.png'><button></button><p style='color:rgb(200, 200, 200)'>Pale</p>";
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      conformanceTarget: { version: "2.0", level: "A" },
    });
    const report: ScanReport = await scanner.scan();
    const find = (guideline: string, text: string): AccessibilityIssue =>
      report.issues.find(
        (issue: AccessibilityIssue): boolean =>
          issue.wcagGuideline === guideline && issue.message.includes(text),
      )!;
    expect(find("1.1.1", "no text alternative").severity).toBe("Critical");
    expect(find("1.1.1", "no text alternative").wcagPrinciple).toBe(
      "Perceivable",
    );
    expect(find("4.1.2", "no accessible name").wcagVersion).toBe("2.0");
    expect(find("1.4.3", "Text contrast").severity).toBe("Info");
    expect(find("1.4.3", "Text contrast").isBeyondTarget).toBe(true);
    expect(report.contentResults?.length).toBeGreaterThan(0);
  });
});

describe("image map areas", (): void => {
  const hideAreas = "<style>area{display:none}</style>";
  const missing = (html: string): string[] =>
    failed(
      ((): ContentCheckResult[] => {
        document.body.innerHTML = hideAreas + html;
        return runContentChecks(document);
      })(),
      "1.1.1",
    ).map((result: ContentCheckResult): string =>
      result.element.tagName.toLowerCase(),
    );

  it("reports an area without a text alternative", (): void => {
    expect(
      missing(
        "<img src='a.png' alt='Regions' usemap='#regions'><map name='regions'><area href='#north' coords='0,0,9,9'></map>",
      ),
    ).toEqual(["area"]);
  });

  it("passes an area with a text alternative", (): void => {
    expect(
      missing(
        "<img src='a.png' alt='Regions' usemap='#regions'><map name='regions'><area href='#north' alt='North' coords='0,0,9,9'></map>",
      ),
    ).toEqual([]);
  });

  it("skips an area whose image is hidden or missing", (): void => {
    expect(
      missing(
        "<img src='a.png' alt='Regions' usemap='#regions' style='display:none'><map name='regions'><area href='#north'></map><map name='unused'><area href='#south'></map>",
      ),
    ).toEqual([]);
  });
});
