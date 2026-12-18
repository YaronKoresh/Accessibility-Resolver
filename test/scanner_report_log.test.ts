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

import { AccessibilityScanner } from "../src/core/scanner";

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

const scanAndCollectLog = async (
  autoFix: boolean,
  autoFixAAA: boolean = true,
): Promise<string[][]> => {
  document.body.innerHTML =
    '<button id="small-button">Go</button><button id="next-button">Next</button>';
  const lines: string[][] = [];
  const collect = (...args: unknown[]): void => {
    lines.push(args.map(String));
  };
  vi.spyOn(console, "log").mockImplementation(collect);
  vi.spyOn(console, "groupCollapsed").mockImplementation(collect);
  vi.spyOn(console, "groupEnd").mockImplementation((): void => {
    void 0;
  });
  await new AccessibilityScanner({
    checkPage: false,
    autoFix,
    autoFixAAA,
    logResults: true,
  }).scan();
  return lines;
};

const findLine = (lines: string[][], text: string): string[] | undefined =>
  lines.find((line: string[]): boolean => line[0].includes(text));

beforeEach(mockLayout);

describe("scanner console report", (): void => {
  it("separates fixed checks from checks still failing", async (): Promise<void> => {
    const lines: string[][] = await scanAndCollectLog(true);
    const summary: string[] | undefined = findLine(lines, "[WCAG 2.2 AAA]");

    expect(summary?.[0]).toContain(
      "6 focus and target size checks: 2 passed, 4 fixed, 0 still failing",
    );
    expect(summary?.[1]).toBe("color: #2e7d32");
    expect(findLine(lines, "Issues Found: %c4")).toBeDefined();
    expect(findLine(lines, "Still Open: %c0")).toBeDefined();
    expect(findLine(lines, "in the checks that ran")).toBeDefined();
  });

  it("keeps level AAA focus appearance checks open by default", async (): Promise<void> => {
    const lines: string[][] = await scanAndCollectLog(true, false);
    const summary: string[] | undefined = findLine(lines, "[WCAG 2.2 AAA]");

    expect(summary?.[0]).toContain(
      "6 focus and target size checks: 2 passed, 2 fixed, 2 still failing",
    );
    expect(summary?.[1]).toBe("color: #c62828");
    expect(findLine(lines, "Still Open: %c2")).toBeDefined();
    expect(findLine(lines, "Focus Visible (2.4.7)")).toBeUndefined();
  });

  it("marks the summary as failing while checks stay open", async (): Promise<void> => {
    const lines: string[][] = await scanAndCollectLog(false);
    const summary: string[] | undefined = findLine(lines, "[WCAG 2.2 AAA]");

    expect(summary?.[0]).toContain(
      "6 focus and target size checks: 2 passed, 0 fixed, 4 still failing",
    );
    expect(summary?.[1]).toBe("color: #c62828");
    expect(findLine(lines, "Still Open: %c4")).toBeDefined();
    expect(findLine(lines, "in the checks that ran")).toBeUndefined();
  });

  it("lists a repeated problem once with its places", async (): Promise<void> => {
    const lines: string[][] = await scanAndCollectLog(false);
    const titles: string[][] = lines.filter((line: string[]): boolean =>
      line[0].includes(" places"),
    );
    const repeated: string[] | undefined = titles[0];

    expect(repeated).toBeDefined();
    expect(repeated?.[0]).toMatch(
      /^%c\d+\.\d+\.\d+ \(A{1,3}\) · %c.+%c · 2 places$/,
    );
    expect(
      lines.filter((line: string[]): boolean => line[0] === repeated?.[0])
        .length,
    ).toBe(1);
    expect(findLine(lines, "%cMessage: ")).toBeUndefined();
  });
});
