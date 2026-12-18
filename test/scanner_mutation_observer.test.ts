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
  document.body.innerHTML = "<p>text</p>";
});

afterEach((): void => {
  document.body.innerHTML = "";
});

const waitFor = (ms: number): Promise<void> =>
  new Promise((resolve: () => void): void => {
    setTimeout(resolve, ms);
  });

describe("scanner mutation observer", (): void => {
  it("does not rescan after the observer is disconnected", async (): Promise<void> => {
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 30,
    });
    const reports: ScanReport[] = [];
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    document.body.appendChild(document.createElement("div"));
    await waitFor(5);
    scanner.disconnectMutationObserver();
    await waitFor(120);
    expect(reports.length).toBe(0);
  });

  it("keeps the debounce timers of two scanners apart", async (): Promise<void> => {
    const first: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 30,
    });
    const second: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 30,
    });
    const firstReports: ScanReport[] = [];
    const secondReports: ScanReport[] = [];
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    first.setupMutationObserver((report: ScanReport): void => {
      firstReports.push(report);
    });
    second.setupMutationObserver((report: ScanReport): void => {
      secondReports.push(report);
    });
    document.body.appendChild(document.createElement("div"));
    await waitFor(500);
    first.disconnectMutationObserver();
    second.disconnectMutationObserver();
    expect(firstReports.length).toBe(1);
    expect(secondReports.length).toBe(1);
  });

  it("still rescans once after a change when connected", async (): Promise<void> => {
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 20,
    });
    const reports: ScanReport[] = [];
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    document.body.appendChild(document.createElement("div"));
    document.body.appendChild(document.createElement("div"));
    await waitFor(120);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(1);
  });

  it("does not rescan because of its own fixes", async (): Promise<void> => {
    document.body.innerHTML = "<button id='small'>Go</button>";
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: true,
      autoFixAAA: true,
      logResults: false,
      mutationDebounceMs: 20,
    });
    const reports: ScanReport[] = [];
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    document.body.appendChild(document.createElement("div"));
    await waitFor(200);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(1);
    expect(
      document.getElementById("small")!.getAttribute("data-ar-focus-fix"),
    ).toBe("true");
  });

  it("keeps watching after a rescan", async (): Promise<void> => {
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: true,
      logResults: false,
      mutationDebounceMs: 20,
    });
    const reports: ScanReport[] = [];
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    document.body.appendChild(document.createElement("div"));
    await waitFor(80);
    document.body.appendChild(document.createElement("div"));
    await waitFor(80);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(2);
  });

  it("watches and rescans only the given root", async (): Promise<void> => {
    document.body.innerHTML =
      "<section id='area'><button>In</button></section><button>Out</button>";
    const area: HTMLElement = document.getElementById("area")!;
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      mutationDebounceMs: 20,
    });
    const reports: ScanReport[] = [];
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    }, area);
    document.body.appendChild(document.createElement("div"));
    await waitFor(60);
    expect(reports.length).toBe(0);
    area.appendChild(document.createElement("div"));
    await waitFor(60);
    scanner.disconnectMutationObserver();
    expect(reports.length).toBe(1);
    expect(
      reports[0].wcag22Results?.every(
        (result): boolean => result.element.textContent === "In",
      ),
    ).toBe(true);
  });

  it.each(["aria-expanded", "aria-controls", "aria-activedescendant"])(
    "rescans when %s changes",
    async (attribute: string): Promise<void> => {
      document.body.innerHTML = "<input id='box' role='combobox' />";
      const scanner: AccessibilityScanner = new AccessibilityScanner({
        autoFix: false,
        logResults: false,
        mutationDebounceMs: 20,
      });
      const reports: ScanReport[] = [];
      vi.spyOn(console, "warn").mockImplementation((): void => {
        void 0;
      });
      scanner.setupMutationObserver((report: ScanReport): void => {
        reports.push(report);
      });
      document.getElementById("box")!.setAttribute(attribute, "list");
      await waitFor(120);
      scanner.disconnectMutationObserver();
      expect(reports.length).toBe(1);
    },
  );
});

describe("rescan delay after a quiet period", (): void => {
  const QUIET_RESCANS = 5 as const;
  const PROMPT_MS = 250 as const;

  const settleIntoBackoff = async (): Promise<{
    scanner: AccessibilityScanner;
    reports: ScanReport[];
    box: HTMLElement;
  }> => {
    document.body.innerHTML = "<div id='box'>Text</div>";
    vi.spyOn(console, "warn").mockImplementation((): void => {
      void 0;
    });
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      waitForMotion: false,
      mutationDebounceMs: 30,
    });
    await scanner.scan();
    const reports: ScanReport[] = [];
    scanner.setupMutationObserver((report: ScanReport): void => {
      reports.push(report);
    });
    const box: HTMLElement = document.getElementById("box")!;
    for (let round: number = 1; round <= QUIET_RESCANS; round++) {
      box.className = `round-${round}`;
      for (let waited: number = 0; reports.length < round; waited += 20) {
        if (waited > 4000) throw new Error("the quiet rescan never ran");
        await waitFor(20);
      }
    }
    return { scanner, reports, box };
  };

  it("keeps the long delay while nobody uses the page", async (): Promise<void> => {
    const { scanner, reports, box } = await settleIntoBackoff();
    box.insertAdjacentHTML("afterend", "<img src='a.png'>");
    await waitFor(PROMPT_MS);
    expect(reports).toHaveLength(QUIET_RESCANS);
    scanner.disconnectMutationObserver();
  });

  it("rescans promptly once the user presses a key or a pointer", async (): Promise<void> => {
    const { scanner, reports, box } = await settleIntoBackoff();
    window.dispatchEvent(new window.Event("keydown"));
    box.insertAdjacentHTML("afterend", "<img src='a.png'>");
    await waitFor(PROMPT_MS);
    expect(reports).toHaveLength(QUIET_RESCANS + 1);
    expect(reports[QUIET_RESCANS].newIssues.length).toBeGreaterThan(0);
    scanner.disconnectMutationObserver();
  });

  it("brings a rescan that is already waiting forward", async (): Promise<void> => {
    const { scanner, reports, box } = await settleIntoBackoff();
    box.insertAdjacentHTML("afterend", "<img src='a.png'>");
    await waitFor(40);
    window.dispatchEvent(new window.Event("pointerdown"));
    await waitFor(PROMPT_MS);
    expect(reports).toHaveLength(QUIET_RESCANS + 1);
    scanner.disconnectMutationObserver();
  });

  it("stops listening for input after disconnect", async (): Promise<void> => {
    const { scanner } = await settleIntoBackoff();
    const remove: ReturnType<typeof vi.spyOn> = vi.spyOn(
      window,
      "removeEventListener",
    );
    scanner.disconnectMutationObserver();
    expect(
      remove.mock.calls.map((call: unknown[]): string => String(call[0])),
    ).toEqual(expect.arrayContaining(["pointerdown", "keydown"]));
  });
});
