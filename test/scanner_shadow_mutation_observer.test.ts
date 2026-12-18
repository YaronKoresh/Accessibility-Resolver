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
  vi.restoreAllMocks();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const waitFor = (ms: number): Promise<void> =>
  new Promise((resolve: () => void): void => {
    setTimeout(resolve, ms);
  });

const waitForReports = async (
  reports: ScanReport[],
  count: number,
): Promise<void> => {
  for (let waited: number = 0; waited < 3000; waited += 20) {
    if (reports.length >= count) break;
    await waitFor(20);
  }
  await waitFor(60);
};

const watch = (
  options: {
    autoFix?: boolean;
    autoFixAAA?: boolean;
    includeShadowDOM?: boolean;
    maxShadowDepth?: number;
  } = {},
): { scanner: AccessibilityScanner; reports: ScanReport[] } => {
  const scanner: AccessibilityScanner = new AccessibilityScanner({
    autoFix: false,
    logResults: false,
    mutationDebounceMs: 20,
    ...options,
  });
  const reports: ScanReport[] = [];
  vi.spyOn(console, "warn").mockImplementation((): void => {
    void 0;
  });
  scanner.setupMutationObserver((report: ScanReport): void => {
    reports.push(report);
  });
  return { scanner, reports };
};

const addHost = (parent: ParentNode, html: string): ShadowRoot => {
  const host: HTMLElement = document.createElement("div");
  const shadow: ShadowRoot = host.attachShadow({ mode: "open" });
  shadow.innerHTML = html;
  parent.appendChild(host);
  return shadow;
};

describe("scanner mutation observer in shadow roots", (): void => {
  it("rescans when aria-expanded changes inside a shadow root", async (): Promise<void> => {
    const shadow: ShadowRoot = addHost(
      document.body,
      "<input id='box' role='combobox' aria-expanded='false' />",
    );
    const { scanner, reports } = watch();
    expect(scanner.getObservedShadowRoots()).toEqual([shadow]);
    shadow.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitFor(100);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(1);
  });

  it("rescans when a nested shadow root changes", async (): Promise<void> => {
    const outer: ShadowRoot = addHost(document.body, "<section></section>");
    const inner: ShadowRoot = addHost(
      outer.querySelector("section")!,
      "<input id='box' role='combobox' aria-expanded='false' />",
    );
    const { scanner, reports } = watch();
    expect(scanner.getObservedShadowRoots()).toEqual([outer, inner]);
    inner.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitFor(100);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(1);
  });

  it("observes a shadow root added later after the next rescan", async (): Promise<void> => {
    const { scanner, reports } = watch();
    expect(scanner.getObservedShadowRoots()).toEqual([]);
    const shadow: ShadowRoot = addHost(
      document.body,
      "<input id='box' role='combobox' aria-expanded='false' />",
    );
    await waitForReports(reports, 1);
    expect(reports.length).toBe(1);
    expect(scanner.getObservedShadowRoots()).toEqual([shadow]);
    shadow.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitForReports(reports, 2);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(2);
  });

  it("does not observe shadow roots when includeShadowDOM is false", async (): Promise<void> => {
    const shadow: ShadowRoot = addHost(
      document.body,
      "<input id='box' role='combobox' aria-expanded='false' />",
    );
    const { scanner, reports } = watch({ includeShadowDOM: false });
    expect(scanner.getObservedShadowRoots()).toEqual([]);
    shadow.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitFor(100);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(0);
  });

  it("does not observe shadow roots deeper than maxShadowDepth", async (): Promise<void> => {
    const outer: ShadowRoot = addHost(document.body, "<section></section>");
    const inner: ShadowRoot = addHost(
      outer.querySelector("section")!,
      "<input id='box' role='combobox' aria-expanded='false' />",
    );
    const { scanner, reports } = watch({ maxShadowDepth: 1 });
    expect(scanner.getObservedShadowRoots()).toEqual([outer]);
    inner.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitFor(100);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(0);
  });

  it("stops watching shadow roots after disconnect", async (): Promise<void> => {
    const shadow: ShadowRoot = addHost(
      document.body,
      "<input id='box' role='combobox' aria-expanded='false' />",
    );
    const { scanner, reports } = watch();
    scanner.disconnectMutationObserver();
    expect(scanner.getObservedShadowRoots()).toEqual([]);
    shadow.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitFor(100);
    expect(reports.length).toBe(0);
  });

  it("does not rescan because of its own fixes inside a shadow root", async (): Promise<void> => {
    const shadow: ShadowRoot = addHost(
      document.body,
      "<button id='small'>Go</button>",
    );
    const { scanner, reports } = watch({ autoFix: true, autoFixAAA: true });
    shadow.getElementById("small")!.setAttribute("title", "changed");
    await waitFor(250);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(1);
    expect(reports[0].autoFixedCount).toBeGreaterThan(0);
    expect(
      shadow.getElementById("small")!.getAttribute("data-ar-focus-fix"),
    ).toBe("true");
    expect(shadow.querySelectorAll("#ar-focus-appearance-fix")).toHaveLength(1);
  });
});

describe("shadow roots attached while watching", (): void => {
  const COMBOBOX =
    "<input id='box' role='combobox' aria-expanded='false' />" as const;

  const addPlainHost = (parent: ParentNode): HTMLElement => {
    const host: HTMLElement = document.createElement("div");
    parent.appendChild(host);
    return host;
  };

  it("observes a root attached to an element that is already watched", async (): Promise<void> => {
    const host: HTMLElement = addPlainHost(document.body);
    const { scanner, reports } = watch();
    await waitFor(60);
    expect(reports.length).toBe(0);

    const shadow: ShadowRoot = host.attachShadow({ mode: "open" });
    expect(scanner.getObservedShadowRoots()).toEqual([shadow]);
    shadow.innerHTML = COMBOBOX;
    await waitFor(100);
    expect(reports.length).toBe(1);
    expect(scanner.getObservedShadowRoots()).toEqual([shadow]);

    shadow.getElementById("box")!.setAttribute("aria-expanded", "true");
    await waitFor(100);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(2);
  });

  it("observes a root attached inside a watched shadow root", async (): Promise<void> => {
    const outer: ShadowRoot = addHost(document.body, "<section></section>");
    const { scanner, reports } = watch();
    const inner: ShadowRoot = outer
      .querySelector("section")!
      .attachShadow({ mode: "open" });
    expect(scanner.getObservedShadowRoots()).toEqual([outer, inner]);
    await waitFor(100);
    expect(reports.length).toBe(1);
    scanner.disconnectMutationObserver();
  });

  it("ignores closed roots, roots outside the watched root and roots that are too deep", async (): Promise<void> => {
    const watched: HTMLElement = addPlainHost(document.body);
    const outside: HTMLElement = addPlainHost(document.body);
    const outer: ShadowRoot = addHost(watched, "<section></section>");
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 20,
      maxShadowDepth: 1,
    });
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    }, watched);

    addPlainHost(watched).attachShadow({ mode: "closed" });
    await waitFor(100);
    reports.length = 0;
    outside.attachShadow({ mode: "open" });
    outer.querySelector("section")!.attachShadow({ mode: "open" });
    document.createElement("div").attachShadow({ mode: "open" });
    await waitFor(100);
    expect(scanner.getObservedShadowRoots()).toEqual([outer]);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(0);
  });

  it("does not react to attached roots when includeShadowDOM is false", async (): Promise<void> => {
    const host: HTMLElement = addPlainHost(document.body);
    const { scanner, reports } = watch({ includeShadowDOM: false });
    host.attachShadow({ mode: "open" }).innerHTML = COMBOBOX;
    await waitFor(100);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(0);
  });

  it("wraps attachShadow only while a scanner is watching", async (): Promise<void> => {
    const original: Element["attachShadow"] = Element.prototype.attachShadow;
    const first: { scanner: AccessibilityScanner; reports: ScanReport[] } =
      watch();
    const second: { scanner: AccessibilityScanner; reports: ScanReport[] } =
      watch();
    expect(Element.prototype.attachShadow).not.toBe(original);
    first.scanner.setupMutationObserver();
    first.scanner.disconnectMutationObserver();
    expect(Element.prototype.attachShadow).not.toBe(original);
    second.scanner.disconnectMutationObserver();
    expect(Element.prototype.attachShadow).toBe(original);

    const host: HTMLElement = addPlainHost(document.body);
    host.attachShadow({ mode: "open" }).innerHTML = COMBOBOX;
    await waitFor(100);
    expect(first.reports.length + second.reports.length).toBe(0);
  });
});
