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

import { getFocusedStyle } from "../src/rules/focus-style";
import {
  autoFixFocusAppearance,
  checkFocusAppearance,
  type FocusAppearanceCheckResult,
} from "../src/rules/wcag22";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM(
    "<!doctype html><html><head></head><body></body></html>",
  );
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("ShadowRoot", dom.window.ShadowRoot);
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

beforeEach((): void => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const page = (css: string, html: string): HTMLElement => {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = html;
  return document.getElementById("target")!;
};

describe("focus appearance reads focus styles", (): void => {
  it("passes a target whose focus-visible rule draws a strong outline", (): void => {
    const target: HTMLElement = page(
      ".b:focus-visible { outline: 3px solid #0056b3; }",
      "<button id='target' class='b'>Go</button>",
    );
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.passed).toBe(true);
    expect(result.measurements?.outlineWidth).toBe(3);
  });

  it("fails a target whose focus rule removes the outline", (): void => {
    const target: HTMLElement = page(
      "button:focus { outline: none; }",
      "<button id='target' style='outline-width: 3px; outline-style: solid; outline-color: #000'>Go</button>",
    );
    expect(checkFocusAppearance(target).passed).toBe(false);
  });

  it("keeps important declarations over later ones", (): void => {
    const target: HTMLElement = page(
      ".b:focus-visible { outline: 3px solid #000 !important; } .b:focus-visible { outline: none; }",
      "<button id='target' class='b'>Go</button>",
    );
    expect(getFocusedStyle(target).outlineStyle).toBe("solid");
  });

  it("ignores rules for a focused ancestor", (): void => {
    const target: HTMLElement = page(
      ".wrap:focus .b { outline: 3px solid #000; }",
      "<div class='wrap'><button id='target' class='b'>Go</button></div>",
    );
    expect(getFocusedStyle(target).fromFocusRule).toBe(false);
  });

  it("matches a selector list with nested commas", (): void => {
    const target: HTMLElement = page(
      ":is(a, .b):focus-visible, input:focus { outline: 3px solid #000; }",
      "<button id='target' class='b'>Go</button>",
    );
    expect(getFocusedStyle(target).fromFocusRule).toBe(true);
  });

  it("converts em widths to pixels", (): void => {
    const target: HTMLElement = page(
      ".b:focus-visible { outline: 0.25em solid #000; }",
      "<button id='target' class='b' style='font-size: 16px'>Go</button>",
    );
    expect(checkFocusAppearance(target).measurements?.outlineWidth).toBe(4);
  });

  it("passes after the automatic focus fix is applied", (): void => {
    const target: HTMLElement = page("", "<button id='target'>Go</button>");
    expect(checkFocusAppearance(target).passed).toBe(false);
    autoFixFocusAppearance(target);
    expect(checkFocusAppearance(target).passed).toBe(true);
  });

  it("reads focus rules from the target's shadow root", (): void => {
    document.head.innerHTML =
      "<style>button:focus-visible { outline: 3px solid #000; }</style>";
    const sheet: CSSStyleSheet = document.styleSheets[0] as CSSStyleSheet;
    document.body.innerHTML = "<div id='host'></div>";
    const root: ShadowRoot = document
      .getElementById("host")!
      .attachShadow({ mode: "open" });
    root.innerHTML = "<button>In</button>";
    Object.defineProperty(root, "styleSheets", { value: [sheet] });
    const button: HTMLElement = root.querySelector("button")!;
    expect(getFocusedStyle(button).fromFocusRule).toBe(true);
  });

  it("does not use document focus rules inside a shadow root", (): void => {
    document.head.innerHTML =
      "<style>button:focus-visible { outline: 3px solid #000; }</style>";
    document.body.innerHTML = "<div id='host'></div>";
    const root: ShadowRoot = document
      .getElementById("host")!
      .attachShadow({ mode: "open" });
    root.innerHTML = "<button>In</button>";
    Object.defineProperty(root, "styleSheets", { value: [] });
    const button: HTMLElement = root.querySelector("button")!;
    expect(getFocusedStyle(button).fromFocusRule).toBe(false);
  });
});
