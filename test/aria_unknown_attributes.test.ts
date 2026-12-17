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
  findUnknownARIAAttributes,
  type UnknownARIAAttribute,
} from "../src/core/aria-validator";
import { AccessibilityScanner, type ScanReport } from "../src/core/scanner";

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
  document.body.innerHTML = "";
});

describe("unknown ARIA attributes", (): void => {
  it("reports aria attributes that WAI-ARIA does not define", (): void => {
    document.body.innerHTML =
      '<div id="box" role="combobox" aria-auto="list" aria-expanded="false" aria-labeledby="x"></div>';
    const unknown: UnknownARIAAttribute[] = findUnknownARIAAttributes();

    expect(
      unknown.map((entry: UnknownARIAAttribute): string => entry.attribute),
    ).toEqual(["aria-auto", "aria-labeledby"]);
    expect(unknown[0].element).toBe(document.getElementById("box"));
  });

  it("accepts defined attributes and ignores other prefixes", (): void => {
    document.body.innerHTML =
      '<div aria-label="a" aria-description="b" aria-colindextext="c" data-aria-auto="d"></div>';

    expect(findUnknownARIAAttributes()).toEqual([]);
  });

  it("finds unknown attributes inside open shadow roots", (): void => {
    const host: HTMLElement = document.createElement("div");
    document.body.appendChild(host);
    host.attachShadow({ mode: "open" }).innerHTML =
      '<span aria-auto="list"></span>';

    expect(findUnknownARIAAttributes().length).toBe(1);
    expect(findUnknownARIAAttributes(document, false).length).toBe(0);
  });

  it("adds an unresolved issue to the scan report", async (): Promise<void> => {
    document.body.innerHTML = '<div aria-auto="list"></div>';
    const report: ScanReport = await new AccessibilityScanner({
      checkPage: false,
      autoFix: false,
      logResults: false,
    }).scan();

    expect(report.unknownARIAAttributes?.length).toBe(1);
    expect(report.totalIssues).toBe(1);
    expect(report.unresolvedCount).toBe(1);
    expect(report.issues[0].message).toBe('Unknown ARIA attribute "aria-auto"');
    expect(report.issues[0].wcagGuideline).toBe("4.1.2");
  });
});
