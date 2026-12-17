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

import { checkTargetSize } from "../src/rules/wcag22";

import { mockFixedLayout } from "./layout_support";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("Element", dom.window.Element);
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

beforeEach((): void => {
  mockFixedLayout();
  document.body.innerHTML = "";
});

afterEach((): void => {
  vi.restoreAllMocks();
});

const isExempt = (html: string): boolean => {
  document.body.innerHTML = `${html}<div><button>Other</button></div>`;
  return checkTargetSize(document.getElementById("t")!).passed;
};

describe("inline target exception", (): void => {
  it("exempts a link inside a sentence", (): void => {
    expect(
      isExempt(
        "<p>Read the <a id='t' href='#'>terms</a> before you start.</p>",
      ),
    ).toBe(true);
  });

  it("exempts a link wrapped in inline formatting inside a sentence", (): void => {
    expect(
      isExempt(
        "<p>Read the <strong><a id='t' href='#'>terms</a></strong> first.</p>",
      ),
    ).toBe(true);
  });

  it("does not exempt a link whose only neighbour is another target", (): void => {
    expect(
      isExempt(
        "<div><a id='t' href='#'>x</a><button>A long button label for the form</button></div>",
      ),
    ).toBe(false);
  });

  it("does not exempt a link on its own line after a break", (): void => {
    expect(isExempt("<p>Intro text<br><a id='t' href='#'>x</a></p>")).toBe(
      false,
    );
  });

  it("does not exempt a block level target", (): void => {
    expect(
      isExempt(
        "<p>Some words <button id='t' style='display: block'>Go</button> more words</p>",
      ),
    ).toBe(false);
  });
});
