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
  type ContentCheckResult,
  runContentChecks,
} from "../src/rules/content";
import { computeElementRendered } from "../src/rules/visibility";

import { mockFixedLayout } from "./layout_support";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM(
    "<!doctype html><html><head></head><body></body></html>",
  );
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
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

const unnamedControls = (): Element[] =>
  runContentChecks(document, false)
    .filter(
      (result: ContentCheckResult): boolean =>
        !result.passed && result.wcagGuideline === "4.1.2",
    )
    .map((result: ContentCheckResult): Element => result.element);

describe("content inside a collapsed details element", (): void => {
  it("is skipped while the details element is closed", (): void => {
    document.body.innerHTML =
      "<details><summary>More</summary><div><button id='inner'></button></div></details>";
    expect(computeElementRendered(document.getElementById("inner")!)).toBe(
      false,
    );
    expect(unnamedControls()).toEqual([]);
  });

  it("is checked once the details element is open", (): void => {
    document.body.innerHTML =
      "<details open><summary>More</summary><button id='inner'></button></details>";
    const inner: HTMLElement = document.getElementById("inner")!;
    expect(computeElementRendered(inner)).toBe(true);
    expect(unnamedControls()).toEqual([inner]);
  });

  it("still checks the summary of a closed details element", (): void => {
    document.body.innerHTML =
      "<details><summary id='summary'></summary><p>Text</p></details>";
    const summary: HTMLElement = document.getElementById("summary")!;
    expect(computeElementRendered(summary)).toBe(true);
    expect(unnamedControls()).toEqual([summary]);
  });

  it("treats only the first summary as the visible one", (): void => {
    document.body.innerHTML =
      "<details><summary>First</summary><summary id='second'>Second</summary></details>";
    expect(computeElementRendered(document.getElementById("second")!)).toBe(
      false,
    );
  });
});

describe("content inside a content-visibility: hidden box", (): void => {
  it("is skipped, while the box itself is still rendered", (): void => {
    document.body.innerHTML =
      "<div id='box' style='content-visibility: hidden'><button id='inner'></button></div>";
    const box: HTMLElement = document.getElementById("box")!;
    const original: typeof window.getComputedStyle = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (element: Element, pseudo?: string | null): CSSStyleDeclaration => {
        const style: CSSStyleDeclaration = original.call(
          window,
          element,
          pseudo,
        );
        if (element !== box) return style;
        return new Proxy(style, {
          get: (target: CSSStyleDeclaration, key: string | symbol): unknown =>
            key === "getPropertyValue"
              ? (name: string): string =>
                  name === "content-visibility"
                    ? "hidden"
                    : target.getPropertyValue(name)
              : Reflect.get(target, key, target),
        });
      },
    );
    expect(computeElementRendered(box)).toBe(true);
    expect(computeElementRendered(document.getElementById("inner")!)).toBe(
      false,
    );
  });
});
