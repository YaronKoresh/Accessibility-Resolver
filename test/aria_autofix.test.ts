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
  document.body.innerHTML = "";
});

const scan = (autoFix: boolean = true): Promise<ScanReport> =>
  new AccessibilityScanner({
    logResults: false,
    autoFix,
    autoFixAAA: false,
  }).scan(document);

describe("ARIA auto-fixes", (): void => {
  it("gives the likely popup the id that aria-controls points to", async (): Promise<void> => {
    document.body.innerHTML =
      '<input role="combobox" aria-expanded="true" aria-controls="combobox-list" aria-label="l"><ul class="ew-combobox-list" role="listbox"></ul>';
    const report: ScanReport = await scan();
    const issue = report.issues.find((i): boolean =>
      i.message.includes("non-existent"),
    )!;
    expect(issue.isAutofixed).toBe(true);
    expect(issue.fix!.changes).toEqual([
      { kind: "attribute", name: "id", before: null, after: "combobox-list" },
    ]);
    expect(document.querySelector("ul")!.id).toBe("combobox-list");
  });

  it("leaves the page alone when autoFix is off", async (): Promise<void> => {
    document.body.innerHTML =
      '<input role="combobox" aria-controls="combobox-list" aria-label="l"><ul class="ew-combobox-list" role="listbox"></ul>';
    const report: ScanReport = await scan(false);
    expect(report.autoFixedCount).toBe(0);
    expect(document.querySelector("ul")!.id).toBe("");
  });

  it("does not rename an element that already has another id", async (): Promise<void> => {
    document.body.innerHTML =
      '<input role="combobox" aria-controls="combobox-list" aria-label="l"><ul id="ew-combobox-list" role="listbox"></ul>';
    const report: ScanReport = await scan();
    expect(document.querySelector("ul")!.id).toBe("ew-combobox-list");
    expect(report.autoFixedIssues.length).toBe(0);
  });

  it("renames a misspelled ARIA attribute and keeps its value", async (): Promise<void> => {
    document.body.innerHTML =
      '<span id="t">Name</span><button aria-labeledby="t">x</button>';
    const report: ScanReport = await scan();
    const button: Element = document.querySelector("button")!;
    expect(button.getAttribute("aria-labelledby")).toBe("t");
    expect(button.hasAttribute("aria-labeledby")).toBe(false);
    const issue = report.issues.find((i): boolean =>
      i.message.includes("aria-labeledby"),
    )!;
    expect(issue.isAutofixed).toBe(true);
    expect(issue.fix!.changes.map((c) => c.name).sort()).toEqual([
      "aria-labeledby",
      "aria-labelledby",
    ]);
  });

  it("does not guess when the attribute name is ambiguous", async (): Promise<void> => {
    document.body.innerHTML = '<div aria-auto="list">x</div>';
    const report: ScanReport = await scan();
    expect(document.querySelector("div")!.getAttribute("aria-auto")).toBe(
      "list",
    );
    expect(report.autoFixedIssues.length).toBe(0);
  });
});

describe("rescan report", (): void => {
  const capture = (): string[] => {
    const lines: string[] = [];
    const add = (...a: unknown[]): void => {
      lines.push(a.map(String).join(" "));
    };
    vi.spyOn(console, "log").mockImplementation(add);
    vi.spyOn(console, "groupCollapsed").mockImplementation(add);
    vi.spyOn(console, "groupEnd").mockImplementation((): void => undefined);
    return lines;
  };
  const rescan = (scanner: AccessibilityScanner): Promise<ScanReport> =>
    (
      scanner as unknown as {
        runScan(r: Document, rescan: boolean): Promise<ScanReport>;
      }
    ).runScan(document, true);

  it("shows one consistent set of numbers that includes earlier fixes", async (): Promise<void> => {
    document.body.innerHTML =
      '<span id="t">Name</span><button aria-labeledby="t">x</button>';
    const lines: string[] = capture();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: true,
      autoFixAAA: false,
    });
    await scanner.scan(document);
    lines.length = 0;
    const extra: HTMLElement = document.createElement("button");
    extra.setAttribute("aria-labeledby", "t");
    extra.textContent = "y";
    document.body.appendChild(extra);
    await rescan(scanner);
    vi.restoreAllMocks();
    expect(
      lines.some((l: string): boolean => l.includes("1 newly fixed")),
    ).toBe(true);
    const num = (label: string): number =>
      Number(
        new RegExp(`${label}: %c(\\d+)`).exec(
          lines.find((l: string): boolean => l.includes(`${label}: %c`)) ?? "",
        )?.[1],
      );
    expect(num("Auto-Fixed")).toBe(2);
    expect(num("Issues Found")).toBe(num("Auto-Fixed") + num("Still Open"));
    expect(
      lines.filter((l: string): boolean =>
        l.includes("Renamed the misspelled attribute"),
      ).length,
    ).toBe(2);
    expect(lines.some((l: string): boolean => l.includes("so far"))).toBe(
      false,
    );
  });

  it("prints a single line when nothing changed", async (): Promise<void> => {
    document.body.innerHTML = "<p>text</p>";
    const lines: string[] = capture();
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      logResults: true,
    });
    await scanner.scan(document);
    lines.length = 0;
    await rescan(scanner);
    vi.restoreAllMocks();
    expect(
      lines.filter((l: string): boolean => l.includes("[Rescan]")).length,
    ).toBe(1);
    expect(
      lines.some((l: string): boolean =>
        l.includes("No change since the previous scan"),
      ),
    ).toBe(true);
    expect(
      lines.some((l: string): boolean =>
        l.includes("Accessibility Scan Report"),
      ),
    ).toBe(false);
  });
});
