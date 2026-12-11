import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  autoFixWCAG22Results,
  checkFocusAppearance,
  checkTargetSize,
  getWCAG22Summary,
  runWCAG22Checks,
  type WCAG22CheckResult,
} from "../src/rules/wcag22";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM(
    "<!doctype html><html><head></head><body><button id='go'>Go</button></body></html>",
  );
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("Document", dom.window.Document);
  vi.stubGlobal("ShadowRoot", dom.window.ShadowRoot);
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

describe("WCAG 2.2 success criteria", (): void => {
  it("reports focus appearance as 2.4.13 at level AAA", (): void => {
    const result: WCAG22CheckResult = checkFocusAppearance(
      document.getElementById("go")!,
    );

    expect(result.wcagGuideline).toBe("2.4.13");
    expect(result.wcagLevel).toBe("AAA");
  });

  it("reports target size as 2.5.8 at level AA", (): void => {
    const result: WCAG22CheckResult = checkTargetSize(
      document.getElementById("go")!,
    );

    expect(result.wcagGuideline).toBe("2.5.8");
    expect(result.wcagLevel).toBe("AA");
  });

  it("counts and fixes focus appearance results", (): void => {
    const results: WCAG22CheckResult[] = runWCAG22Checks(document, false);

    expect(getWCAG22Summary(results).focusAppearanceIssues).toBe(1);

    autoFixWCAG22Results(results);

    const focusResult: WCAG22CheckResult | undefined = results.find(
      (r: WCAG22CheckResult): boolean => r.wcagGuideline === "2.4.13",
    );
    expect(focusResult?.isAutofixed).toBe(true);
    expect(
      document.getElementById("go")!.getAttribute("data-ar-focus-fix"),
    ).toBe("true");
  });
});
