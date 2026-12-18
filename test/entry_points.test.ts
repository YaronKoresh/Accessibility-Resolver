import { readFileSync } from "node:fs";

import { JSDOM } from "jsdom";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";

let dom: JSDOM;

const setReadyState = (state: string): void => {
  Object.defineProperty(dom.window.document, "readyState", {
    configurable: true,
    get: (): string => state,
  });
};

beforeEach((): void => {
  dom = new JSDOM("<!doctype html><html><head></head><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("MutationObserver", dom.window.MutationObserver);
  vi.stubGlobal("CSS", { escape: (value: string): string => value });
  vi.stubGlobal("Document", dom.window.Document);
  vi.stubGlobal("ShadowRoot", dom.window.ShadowRoot);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubGlobal("Element", dom.window.Element);
  vi.stubGlobal("Node", dom.window.Node);
  vi.resetModules();
});

afterEach((): void => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("package entry points", (): void => {
  it.each(["loading", "complete"])(
    "runs nothing when the library entry is imported while the document is %s",
    async (state: string): Promise<void> => {
      setReadyState(state);
      const log: MockInstance = vi
        .spyOn(console, "log")
        .mockImplementation((): void => {
          void 0;
        });
      const warn: MockInstance = vi
        .spyOn(console, "warn")
        .mockImplementation((): void => {
          void 0;
        });
      const listen: MockInstance = vi.spyOn(document, "addEventListener");
      const timer: MockInstance = vi.spyOn(globalThis, "setTimeout");

      const library: typeof import("../src/index") =
        await import("../src/index");

      expect(typeof library.init).toBe("function");
      expect(typeof library.AccessibilityScanner).toBe("function");
      expect(log).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      expect(listen).not.toHaveBeenCalled();
      expect(timer).not.toHaveBeenCalled();
      expect(
        (window as unknown as { accessibilityScanGlobalResults?: unknown })
          .accessibilityScanGlobalResults,
      ).toBeUndefined();
    },
  );

  it("waits for DOMContentLoaded in the auto entry while the document loads", async (): Promise<void> => {
    setReadyState("loading");
    const listen: MockInstance = vi
      .spyOn(document, "addEventListener")
      .mockImplementation((): void => {
        void 0;
      });
    const timer: MockInstance = vi.spyOn(globalThis, "setTimeout");

    await import("../src/auto");

    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen).toHaveBeenCalledWith(
      "DOMContentLoaded",
      expect.any(Function),
    );
    expect(timer).not.toHaveBeenCalled();
  });

  it("schedules init in the auto entry when the document is ready", async (): Promise<void> => {
    setReadyState("complete");
    const listen: MockInstance = vi.spyOn(document, "addEventListener");
    const timer: MockInstance = vi
      .spyOn(globalThis, "setTimeout")
      .mockImplementation(
        (): ReturnType<typeof setTimeout> =>
          0 as unknown as ReturnType<typeof setTimeout>,
      );

    await import("../src/auto");

    expect(timer).toHaveBeenCalledTimes(1);
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 0);
    expect(listen).not.toHaveBeenCalled();
  });

  it("exports the same names from both entries", async (): Promise<void> => {
    setReadyState("loading");
    vi.spyOn(document, "addEventListener").mockImplementation((): void => {
      void 0;
    });
    const library: typeof import("../src/index") = await import("../src/index");
    const auto: typeof import("../src/auto") = await import("../src/auto");

    expect(Object.keys(auto).sort()).toEqual(Object.keys(library).sort());
    expect(Object.keys(library)).not.toContain("AR_SELECTOR_STRINGS");
    expect(Object.keys(library.AR_CONFIG).sort()).toEqual([
      "MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS",
      "WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST",
      "WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX",
      "WCAG_22_MIN_TARGET_SIZE_PX",
    ]);
  });

  it("scans, logs and stores the report when init runs", async (): Promise<void> => {
    setReadyState("loading");
    const log: MockInstance = vi
      .spyOn(console, "log")
      .mockImplementation((): void => {
        void 0;
      });
    vi.spyOn(console, "groupCollapsed").mockImplementation((): void => {
      void 0;
    });
    vi.spyOn(console, "groupEnd").mockImplementation((): void => {
      void 0;
    });
    const library: typeof import("../src/index") = await import("../src/index");
    const observe: MockInstance = vi.spyOn(
      library.AccessibilityScanner.prototype,
      "setupMutationObserver",
    );
    observe.mockImplementation((): void => {
      void 0;
    });

    library.init();
    await new Promise((resolve: () => void): void => {
      setTimeout(resolve, 20);
    });

    expect(String(log.mock.calls[0][0])).toContain("Made by");
    expect(
      (window as unknown as { accessibilityScanGlobalResults?: unknown })
        .accessibilityScanGlobalResults,
    ).toBeDefined();
    expect(observe).toHaveBeenCalledTimes(1);
  });

  it("stores the report of every later rescan when init runs", async (): Promise<void> => {
    setReadyState("loading");
    vi.spyOn(console, "log").mockImplementation((): void => {
      void 0;
    });
    vi.spyOn(console, "groupCollapsed").mockImplementation((): void => {
      void 0;
    });
    vi.spyOn(console, "groupEnd").mockImplementation((): void => {
      void 0;
    });
    const library: typeof import("../src/index") = await import("../src/index");
    const observe: MockInstance = vi.spyOn(
      library.AccessibilityScanner.prototype,
      "setupMutationObserver",
    );
    observe.mockImplementation((): void => {
      void 0;
    });

    library.init();
    await new Promise((resolve: () => void): void => {
      setTimeout(resolve, 20);
    });
    const onRescan: unknown = observe.mock.calls[0]?.[0];
    const later: { totalIssues: number } = { totalIssues: 7 };
    expect(typeof onRescan).toBe("function");
    (onRescan as (report: unknown) => void)(later);

    expect(
      (window as unknown as { accessibilityScanGlobalResults?: unknown })
        .accessibilityScanGlobalResults,
    ).toBe(later);
  });

  it("passes window.accessibilityResolverOptions to the scan in the auto entry", async (): Promise<void> => {
    setReadyState("loading");
    vi.spyOn(console, "log").mockImplementation((): void => {
      void 0;
    });
    (
      window as unknown as { accessibilityResolverOptions?: object }
    ).accessibilityResolverOptions = {
      logResults: false,
      conformanceTarget: { version: "2.0", level: "AA" },
    };
    const listen: MockInstance = vi.spyOn(document, "addEventListener");
    const auto: typeof import("../src/auto") = await import("../src/auto");
    vi.spyOn(
      auto.AccessibilityScanner.prototype,
      "setupMutationObserver",
    ).mockImplementation((): void => {
      void 0;
    });

    (listen.mock.calls[0][1] as () => void)();
    await new Promise((resolve: () => void): void => {
      setTimeout(resolve, 20);
    });

    expect(
      (
        window as unknown as {
          accessibilityScanGlobalResults?: {
            conformanceTarget: { version: string; level: string };
          };
        }
      ).accessibilityScanGlobalResults?.conformanceTarget,
    ).toEqual({ version: "2.0", level: "AA" });
  });

  it("maps the auto entry to an ES module build and not to the script", (): void => {
    const manifest: { exports: Record<string, string> } = JSON.parse(
      readFileSync("package.json", "utf8"),
    ) as { exports: Record<string, string> };
    const buildConfig: string = readFileSync("tsup.config.ts", "utf8");

    expect(manifest.exports["./auto"]).toBe("./dist/auto.mjs");
    expect(manifest.exports["."]).toBe("./dist/index.mjs");
    expect(buildConfig).toMatch(
      /entry: \{ auto: 'src\/auto\.ts' \},\s*format: \["esm"\]/,
    );
  });
});
