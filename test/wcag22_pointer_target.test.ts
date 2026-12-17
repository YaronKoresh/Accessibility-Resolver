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

import {
  checkTargetSize,
  runWCAG22Checks,
  type TargetSizeCheckResult,
  type WCAG22CheckResult,
} from "../src/rules/wcag22";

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
});

const place = (
  id: string,
  left: number,
  top: number,
  width: number,
  height: number,
): HTMLElement => {
  const el: HTMLElement = document.getElementById(id)!;
  el.getBoundingClientRect = (): DOMRect =>
    ({
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
    }) as DOMRect;
  return el;
};

const guidelinesFor = (
  results: WCAG22CheckResult[],
  element: Element,
): string[] =>
  results
    .filter((result: WCAG22CheckResult): boolean => result.element === element)
    .map((result: WCAG22CheckResult): string => result.wcagGuideline);

describe("checkTargetSize only measures real pointer targets", (): void => {
  it("does not report a target with no rendered box", (): void => {
    document.body.innerHTML = "<a id='t' href='#'></a>";
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 0, 0, 0, 0),
    );
    expect(result.passed).toBe(true);
    expect(result.message).toContain("no rendered box");
  });

  it("measures the content of a zero-area link", (): void => {
    document.body.innerHTML =
      "<a id='t' href='#'><span id='c'>content</span></a>";
    place("c", 100, 100, 40, 40);
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 100, 100, 0, 0),
    );
    expect(result.passed).toBe(true);
    expect(result.measurements?.width).toBe(40);
    expect(result.measurements?.height).toBe(40);
  });

  it("does not report a target that an overflow container clips away", (): void => {
    document.body.innerHTML =
      "<div id='clip' style='overflow:hidden'><a id='t' href='#'>slide</a></div>";
    place("clip", 0, 0, 100, 100);
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 200, 0, 10, 10),
    );
    expect(result.passed).toBe(true);
    expect(result.message).toContain("fully clipped");
  });

  it("keeps measuring a target that is only partly clipped", (): void => {
    document.body.innerHTML =
      "<div id='clip' style='overflow:hidden'><a id='t' href='#'>slide</a></div>";
    place("clip", 0, 0, 100, 100);
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 90, 50, 40, 40),
    );
    expect(result.message).not.toContain("fully clipped");
    expect(result.measurements?.width).toBe(40);
  });

  it("ignores a neighbour that is fully clipped", (): void => {
    document.body.innerHTML =
      "<button id='t'>a</button><div id='clip' style='overflow:hidden'><button id='n'>b</button></div>";
    place("clip", 200, 200, 50, 50);
    place("n", 105, 100, 10, 10);
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 100, 100, 10, 10),
    );
    expect(result.passed).toBe(true);
  });

  it("does not compare a page target with a viewport-fixed overlay", (): void => {
    document.body.innerHTML =
      "<button id='t'>a</button><div style='position:fixed'><button id='n'>chat</button></div>";
    place("n", 110, 100, 10, 10);
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 100, 100, 10, 10),
    );
    expect(result.passed).toBe(true);
  });

  it("still compares two targets in the same fixed overlay", (): void => {
    document.body.innerHTML =
      "<div style='position:fixed'><button id='t'>a</button><button id='n'>b</button></div>";
    place("n", 110, 100, 10, 10);
    const result: TargetSizeCheckResult = checkTargetSize(
      place("t", 100, 100, 10, 10),
    );
    expect(result.passed).toBe(false);
  });
});

describe("focus checks only cover keyboard-focusable elements", (): void => {
  it("skips the focus criteria for tabindex -1, disabled and inert targets", (): void => {
    document.body.innerHTML =
      "<a id='live' href='#'>live</a>" +
      "<a id='clone' href='#' tabindex='-1'>clone</a>" +
      "<button id='off' disabled>off</button>" +
      "<div inert><button id='inert'>inert</button></div>";
    const ids: string[] = ["live", "clone", "off", "inert"];
    ids.forEach((id: string, index: number): void => {
      place(id, index * 100, 0, 40, 40);
    });
    const results: WCAG22CheckResult[] = runWCAG22Checks(document);
    expect(guidelinesFor(results, document.getElementById("live")!)).toEqual(
      expect.arrayContaining(["2.5.8", "2.4.7", "2.4.13"]),
    );
    ["clone", "off", "inert"].forEach((id: string): void => {
      const guidelines: string[] = guidelinesFor(
        results,
        document.getElementById(id)!,
      );
      expect(guidelines).not.toContain("2.4.7");
      expect(guidelines).not.toContain("2.4.13");
    });
  });
});
