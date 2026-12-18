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
import { computeAccessibleName } from "../src/rules/accname";
import {
  checkPlaceholderContrast,
  checkTextContrast,
} from "../src/rules/content";
import { isWithinConformanceTarget } from "../src/rules/criteria";
import {
  runStructureChecks,
  type StructureCheckResult,
} from "../src/rules/structure";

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
  document.head.innerHTML = "<title>Shop - Home</title>";
  document.documentElement.setAttribute("lang", "en");
  document.body.innerHTML = "";
  mockFixedLayout(40);
});

afterEach((): void => {
  vi.restoreAllMocks();
});

const run = (html: string): string[] => {
  document.body.innerHTML = `<main><h1>Page</h1>${html}</main>`;
  return runStructureChecks(document).map(
    (result: StructureCheckResult): string =>
      `${result.wcagGuideline} ${result.message}`,
  );
};

describe("page checks", (): void => {
  it("passes a page with a title, a language and a main landmark", (): void => {
    expect(run("<p>Text</p>")).toEqual([]);
  });

  it("reports a missing title and language", (): void => {
    document.head.innerHTML = "";
    document.documentElement.removeAttribute("lang");
    expect(run("")).toEqual([
      "2.4.2 Page has no title",
      "3.1.1 Page has no lang attribute on the html element",
    ]);
  });

  it("reports an invalid language tag and a timed refresh", (): void => {
    document.documentElement.setAttribute("lang", "hebrew!");
    document.head.innerHTML =
      "<title>T</title><meta http-equiv='refresh' content='30'>";
    expect(run("")).toEqual([
      '3.1.1 Page language "hebrew!" is not a valid language tag',
      "2.2.1 Page refreshes or redirects itself after a time limit",
    ]);
  });

  it("reports a page with no way to bypass repeated blocks", (): void => {
    document.body.innerHTML = "<div><p>Text</p></div>";
    expect(
      runStructureChecks(document).map(
        (result: StructureCheckResult): string => result.wcagGuideline,
      ),
    ).toEqual(["2.4.1"]);
    document.body.innerHTML =
      "<a href='#content'>Skip</a><div id='content'><p>Text</p></div>";
    expect(runStructureChecks(document)).toEqual([]);
  });

  it("skips page checks for a fragment or when they are turned off", (): void => {
    document.head.innerHTML = "";
    document.body.innerHTML = "<div id='part'><p>Text</p></div>";
    expect(runStructureChecks(document.getElementById("part")!)).toEqual([]);
    expect(runStructureChecks(document, true, false)).toEqual([]);
  });
});

describe("element checks", (): void => {
  it.each([
    ["<p id='a'>x</p><p id='a'>y</p>", '4.1.1 Duplicate id="a" on 2 elements'],
    ["<h2></h2>", "1.3.1 Heading <h2> is empty"],
    [
      "<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>",
      "1.3.1 Data table has no header cells",
    ],
    ["<div><li>item</li></div>", "1.3.1 List item is not inside a list"],
    ["<div role='buton'>x</div>", '4.1.2 role="buton" is not a WAI-ARIA role'],
    [
      "<iframe src='about:blank'></iframe>",
      "4.1.2 Frame <iframe> has no accessible name",
    ],
    [
      "<div><a href='/x'>Read more</a></div>",
      'Link text "Read more" does not say where the link goes',
    ],
    [
      "<input type='text' placeholder='Name'>",
      "3.3.2 Form field <input> is labelled only by its placeholder",
    ],
    [
      "<div onclick='go()'>Open</div>",
      "2.1.1 Clickable <div> cannot be reached with the keyboard",
    ],
    [
      "<span role='button'>Open</span>",
      '2.1.1 Clickable <span role="button"> cannot be reached with the keyboard',
    ],
    [
      "<marquee>News</marquee>",
      "2.2.2 <marquee> content moves and cannot be paused",
    ],
    [
      "<audio autoplay src='a.mp3'></audio>",
      "1.4.2 <audio> plays sound automatically and has no controls",
    ],
    [
      "<video controls src='a.mp4'></video>",
      "1.2.2 <video> has no captions track",
    ],
    [
      "<div data-bs-ride='carousel'><div>Slide</div></div>",
      "2.2.2 Carousel advances automatically and has no pause control",
    ],
  ])("reports %s", (html: string, expected: string): void => {
    const messages: string[] = run(html);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(expected);
  });

  it.each([
    "<h2>Title</h2>",
    "<table role='presentation'><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>",
    "<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>",
    "<ul><li>item</li></ul>",
    "<div role='button' tabindex='0'>x</div>",
    "<iframe title='Map' src='about:blank'></iframe>",
    "<p>The annual report is ready. <a href='/x'>Read more</a></p>",
    "<article><h3>Volunteering</h3><div><a href='/x'>Read more</a></div></article>",
    "<a href='/x'>Read more about volunteering</a>",
    "<label for='n'>Name</label><input id='n' placeholder='e.g. Dana'>",
    "<div onclick='go()'><button>Open</button></div>",
    "<div role='tab' tabindex='-1'>Tab</div>",
    "<video autoplay muted controls src='a.mp4'></video>",
    "<div data-bs-ride='carousel'><button class='carousel-pause'>Pause</button></div>",
    "<div aria-hidden='true'><h2></h2><div onclick='go()'>x</div></div>",
  ])("passes %s", (html: string): void => {
    expect(run(html)).toEqual([]);
  });
});

describe("criteria removed from later versions", (): void => {
  it("requires 4.1.1 up to WCAG 2.1 only", (): void => {
    expect(
      isWithinConformanceTarget("4.1.1", { version: "2.0", level: "AA" }),
    ).toBe(true);
    expect(
      isWithinConformanceTarget("4.1.1", { version: "2.1", level: "A" }),
    ).toBe(true);
    expect(
      isWithinConformanceTarget("4.1.1", { version: "2.2", level: "AAA" }),
    ).toBe(false);
  });

  it("lists a duplicate id as Info for a WCAG 2.2 target", async (): Promise<void> => {
    document.body.innerHTML =
      "<main><h1>T</h1><p id='a'>x</p><p id='a'>y</p></main>";
    const scan = async (version: "2.0" | "2.2"): Promise<ScanReport> =>
      new AccessibilityScanner({
        autoFix: false,
        logResults: false,
        conformanceTarget: { version, level: "AA" },
      }).scan();
    expect((await scan("2.0")).issues[0].severity).toBe("Moderate");
    const later: ScanReport = await scan("2.2");
    expect(later.issues[0].severity).toBe("Info");
    expect(later.issues[0].recommendation).toContain("was removed in WCAG 2.2");
    expect(later.structureResults).toHaveLength(1);
  });
});

describe("accessible name details", (): void => {
  const name = (html: string): { name: string; source: string } => {
    document.body.innerHTML = html;
    return computeAccessibleName(document.getElementById("t")!);
  };

  it("reports where the name comes from", (): void => {
    expect(name("<input id='t' placeholder='Search'>")).toEqual({
      name: "Search",
      source: "placeholder",
    });
    expect(name("<label>Email <input id='t'></label>").source).toBe("label");
    expect(name("<button id='t'>Go</button>").source).toBe("content");
    expect(name("<button id='t'></button>").source).toBe("none");
  });

  it("follows aria-labelledby inside content and reads embedded values", (): void => {
    expect(
      name(
        "<span id='n'>Cart</span><a id='t' href='#'><span aria-labelledby='n'></span></a>",
      ).name,
    ).toBe("Cart");
    expect(
      name(
        "<label id='l'>Show <select><option selected>10</option></select> rows</label><input id='t' aria-labelledby='l'>",
      ).name,
    ).toBe("Show 10 rows");
  });

  it("does not take a name from content for roles that forbid it", (): void => {
    expect(name("<div id='t' role='textbox'>typed text</div>").name).toBe("");
  });

  it("includes text generated by ::before and drops icon font glyphs", (): void => {
    document.body.innerHTML = "<button id='t' class='x'></button>";
    const target: HTMLElement = document.getElementById("t")!;
    const real: typeof window.getComputedStyle =
      window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (element: Element, pseudo?: string | null): CSSStyleDeclaration =>
        pseudo === "::before"
          ? ({ content: '"Close"' } as CSSStyleDeclaration)
          : pseudo === "::after"
            ? ({ content: '"\uF00D"' } as CSSStyleDeclaration)
            : real(element),
    );
    expect(computeAccessibleName(target).name).toBe("Close");
  });
});

describe("contrast details", (): void => {
  const target = (html: string): HTMLElement => {
    document.body.innerHTML = html;
    return document.getElementById("t")!;
  };

  it("counts the opacity of the text element", (): void => {
    const html = (opacity: string): string =>
      `<div style='background:rgb(255, 255, 255)'><p id='t' style='color:rgb(0, 0, 0);opacity:${opacity}'>Text</p></div>`;
    expect(checkTextContrast(target(html("1"))).passed).toBe(true);
    const faded: ReturnType<typeof checkTextContrast> = checkTextContrast(
      target(html("0.3")),
    );
    expect(faded.passed).toBe(false);
    expect(faded.message).toContain("rgb(179, 179, 179) on rgb(255, 255, 255)");
  });

  it("fades the background too when it is inside the faded ancestor", (): void => {
    const result: ReturnType<typeof checkTextContrast> = checkTextContrast(
      target(
        "<div style='background:rgb(255, 255, 255)'><div style='opacity:0.5;background:rgb(0, 0, 0)'>" +
          "<p id='t' style='color:rgb(255, 255, 255)'>Text</p></div></div>",
      ),
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain(
      "rgb(255, 255, 255) on rgb(128, 128, 128)",
    );
  });

  it("measures placeholder text", (): void => {
    const input: HTMLElement = target(
      "<input id='t' placeholder='Email' style='color:rgb(200, 200, 200);background:rgb(255, 255, 255)'>",
    );
    const result: ReturnType<typeof checkPlaceholderContrast> =
      checkPlaceholderContrast(input);
    expect(result.passed).toBe(false);
    expect(result.message).toContain("Placeholder text contrast is");
  });
});

describe("duplicate ids", (): void => {
  it("reports one finding that carries every element sharing the id", (): void => {
    document.body.innerHTML =
      "<div id='menu'></div><ul id='menu'></ul><p id='menu'></p><p id='other'></p>";
    const results: ReturnType<typeof runStructureChecks> = runStructureChecks(
      document,
      true,
      false,
    ).filter(
      (result: { wcagGuideline: string }): boolean =>
        result.wcagGuideline === "4.1.1",
    );
    expect(results).toHaveLength(1);
    expect(results[0].message).toBe('Duplicate id="menu" on 3 elements');
    expect(results[0].element.tagName).toBe("DIV");
    expect(
      results[0].relatedElements?.map(
        (element: Element): string => element.tagName,
      ),
    ).toEqual(["UL", "P"]);
  });
});

describe("audio that the browser does not draw", (): void => {
  const hidePlayers = "<style>audio:not([controls]){display:none}</style>";

  it("reports autoplaying audio without controls", (): void => {
    expect(run(`${hidePlayers}<audio autoplay src='a.mp3'></audio>`)).toEqual([
      "1.4.2 <audio> plays sound automatically and has no controls",
    ]);
  });

  it("reports autoplaying audio inside a hidden container", (): void => {
    expect(
      run(
        "<div style='display:none'><audio autoplay src='a.mp3'></audio></div>",
      ),
    ).toEqual(["1.4.2 <audio> plays sound automatically and has no controls"]);
  });

  it("passes muted or manually started audio", (): void => {
    expect(
      run(
        `${hidePlayers}<audio autoplay muted src='a.mp3'></audio><audio src='b.mp3'></audio>`,
      ),
    ).toEqual([]);
  });
});
