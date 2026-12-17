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
  hasFocusInsideRelationalPseudo,
  resolveCssVariables,
} from "../src/rules/focus-style";
import {
  checkFocusAppearance,
  checkFocusVisible,
  type FocusAppearanceCheckResult,
} from "../src/rules/wcag22";

import { mockFixedLayout } from "./layout_support";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM(
    "<!doctype html><html><head></head><body></body></html>",
  );
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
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

const page = (css: string, html: string): HTMLElement => {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = html;
  return document.getElementById("target")!;
};

const BUTTON = "<button id='target' class='b'>Go</button>" as const;

describe("resolveCssVariables", (): void => {
  it("reads a custom property declared on an ancestor", (): void => {
    const target: HTMLElement = page(":root{--ring:3px}", BUTTON);
    expect(resolveCssVariables("var(--ring)", target).trim()).toBe("3px");
  });

  it("uses the fallback when the property is not set", (): void => {
    const target: HTMLElement = page("", BUTTON);
    expect(resolveCssVariables("var(--ring, 2px)", target).trim()).toBe("2px");
  });

  it("resolves a nested fallback", (): void => {
    const target: HTMLElement = page(":root{--b:#123456}", BUTTON);
    expect(
      resolveCssVariables("1px solid var(--a, var(--b))", target),
    ).toContain("#123456");
  });

  it("leaves a value without variables untouched", (): void => {
    const target: HTMLElement = page("", BUTTON);
    expect(resolveCssVariables("2px solid red", target)).toBe("2px solid red");
  });
});

describe("checkFocusAppearance resolves the real focus style", (): void => {
  it("reads an outline that is declared through custom properties", (): void => {
    const target: HTMLElement = page(
      ":root{--ring-color:#000}" +
        ".b:focus-visible{outline-width:var(--ring-width,2px);outline-style:solid;outline-color:var(--ring-color)}",
      BUTTON,
    );
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.measurements?.outlineWidth).toBe(2);
    expect(result.passed).toBe(true);
  });

  it("measures an offset outline against what is behind the element", (): void => {
    const target: HTMLElement = page(
      ".b{background:#fff}.b:focus-visible{outline:2px solid #fff;outline-offset:2px}",
      `<div style='background:#000'>${BUTTON}</div>`,
    );
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.measurements?.contrastRatio).toBeCloseTo(21, 0);
    expect(result.passed).toBe(true);
  });

  it("measures an inset outline against the element itself", (): void => {
    const target: HTMLElement = page(
      ".b{background:#fff}.b:focus-visible{outline:2px solid #fff;outline-offset:-2px}",
      `<div style='background:#000'>${BUTTON}</div>`,
    );
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.measurements?.contrastRatio).toBeCloseTo(1, 1);
    expect(result.passed).toBe(false);
  });

  it("resolves currentcolor from the element text colour", (): void => {
    const target: HTMLElement = page(
      ".b{color:#000}.b:focus-visible{outline:2px solid currentcolor}",
      BUTTON,
    );
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.measurements?.contrastRatio).toBeCloseTo(21, 0);
  });

  it("agrees with Focus Visible when the indicator is removed", (): void => {
    const target: HTMLElement = page(
      ":focus-visible{outline:2px solid #000}#target.b{outline:none}",
      BUTTON,
    );
    expect(checkFocusVisible(target).passed).toBe(false);
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.passed).toBe(false);
    expect(result.message).toBe("No visible focus indicator detected");
  });
});

describe("checkFocusVisible follows :has() focus indicators", (): void => {
  const NAV =
    "<a class='anchor'><span class='arrow'></span></a><button id='target' class='b'>Open</button>";

  it("detects focus inside a relational pseudo-class", (): void => {
    expect(
      hasFocusInsideRelationalPseudo(".anchor:has(+ .b:focus-visible) .arrow"),
    ).toBe(true);
    expect(hasFocusInsideRelationalPseudo(".b:focus-visible .arrow")).toBe(
      false,
    );
  });

  it("accepts an indicator drawn on a sibling through :has()", (): void => {
    const target: HTMLElement = page(
      ".b:focus{outline:none}" +
        ".anchor:has(+ .b:focus-visible) .arrow::before{outline:2px solid #000}",
      NAV,
    );
    expect(checkFocusVisible(target).passed).toBe(true);
    expect(target.hasAttribute("data-ar-focus-probe")).toBe(false);
  });

  it("accepts a sibling indicator declared next to a direct focus selector", (): void => {
    const target: HTMLElement = page(
      ".b:focus{outline:none}" +
        ".b:focus-visible,.anchor:has(+ .b:focus-visible) .arrow{box-shadow:0 0 0 2px #000}" +
        ".b.b{box-shadow:none}",
      NAV,
    );
    expect(checkFocusVisible(target).passed).toBe(true);
  });

  it("still fails when the :has() rule targets another element", (): void => {
    const target: HTMLElement = page(
      ".b:focus{outline:none}" +
        ".anchor:has(+ .other:focus-visible) .arrow::before{outline:2px solid #000}",
      NAV,
    );
    expect(checkFocusVisible(target).passed).toBe(false);
  });
});
