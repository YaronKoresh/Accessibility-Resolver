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
import {
  checkFocusableInAriaHidden,
  checkFocusStopRendered,
  checkPositiveTabindex,
  type KeyboardCheckResult,
  runKeyboardChecks,
} from "../src/rules/keyboard";
import type { AccessibilityIssue } from "../src/utils";

import { mockFixedLayout } from "./layout_support";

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
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  mockFixedLayout(40);
});

afterEach((): void => {
  vi.restoreAllMocks();
});

const collapse = (id: string): HTMLElement => {
  const el: HTMLElement = document.getElementById(id)!;
  const empty = (): DOMRect =>
    ({
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
    }) as DOMRect;
  el.getBoundingClientRect = empty;
  el.querySelectorAll("*").forEach((child: Element): void => {
    child.getBoundingClientRect = empty;
  });
  return el;
};

const failuresFor = (results: KeyboardCheckResult[], id: string): string[] =>
  results
    .filter(
      (result: KeyboardCheckResult): boolean =>
        !result.passed && result.element.id === id,
    )
    .map((result: KeyboardCheckResult): string => result.wcagGuideline);

describe("content slotted into a shadow root", (): void => {
  const mountMenu = (panelStyle: string): KeyboardCheckResult[] => {
    document.body.innerHTML =
      '<div id="host"><a id="t" slot="panel" href="#">Docs</a><a id="loose" href="#">Loose</a></div>';
    document.getElementById("host")!.attachShadow({ mode: "open" }).innerHTML =
      `<div style="${panelStyle}"><slot name="panel"></slot></div>`;
    collapse("t");
    collapse("loose");
    return runKeyboardChecks(document);
  };

  it("skips a link whose slot sits in a hidden part of the shadow root", (): void => {
    const results: KeyboardCheckResult[] = mountMenu("display:none");
    expect(
      results.some(
        (result: KeyboardCheckResult): boolean => result.element.id === "t",
      ),
    ).toBe(false);
  });

  it("skips a child of a shadow host that no slot takes", (): void => {
    const results: KeyboardCheckResult[] = mountMenu("");
    expect(
      results.some(
        (result: KeyboardCheckResult): boolean => result.element.id === "t",
      ),
    ).toBe(true);
    expect(
      results.some(
        (result: KeyboardCheckResult): boolean => result.element.id === "loose",
      ),
    ).toBe(false);
  });
});

describe("checkFocusableInAriaHidden", (): void => {
  it("fails a focusable element inside an aria-hidden container", (): void => {
    document.body.innerHTML =
      '<div id="shell" aria-hidden="true"><a id="t" href="#">Close</a></div>';
    const result: KeyboardCheckResult = checkFocusableInAriaHidden(
      document.getElementById("t")!,
    );
    expect(result.passed).toBe(false);
    expect(result.wcagGuideline).toBe("4.1.2");
    expect(result.wcagLevel).toBe("A");
    expect(result.message).toContain('<div id="shell">');
  });

  it("fails a focusable element that is aria-hidden itself", (): void => {
    document.body.innerHTML = '<button id="t" aria-hidden="true">x</button>';
    const result: KeyboardCheckResult = checkFocusableInAriaHidden(
      document.getElementById("t")!,
    );
    expect(result.passed).toBe(false);
    expect(result.message).toContain("the element itself");
  });

  it("passes an exposed element", (): void => {
    document.body.innerHTML =
      '<div aria-hidden="false"><a id="t" href="#">Open</a></div>';
    expect(
      checkFocusableInAriaHidden(document.getElementById("t")!).passed,
    ).toBe(true);
  });
});

describe("checkPositiveTabindex", (): void => {
  it("fails a positive tabindex", (): void => {
    document.body.innerHTML = '<a id="t" href="#" tabindex="3">x</a>';
    const result: KeyboardCheckResult = checkPositiveTabindex(
      document.getElementById("t")!,
    );
    expect(result.passed).toBe(false);
    expect(result.wcagGuideline).toBe("2.4.3");
    expect(result.message).toContain('tabindex="3"');
  });

  it("passes tabindex 0, a missing tabindex and an invalid one", (): void => {
    document.body.innerHTML =
      '<a id="a" href="#" tabindex="0">a</a><a id="b" href="#">b</a><a id="c" href="#" tabindex="x">c</a>';
    ["a", "b", "c"].forEach((id: string): void => {
      expect(checkPositiveTabindex(document.getElementById(id)!).passed).toBe(
        true,
      );
    });
  });
});

describe("checkFocusStopRendered", (): void => {
  it("fails a focusable element with no rendered box", (): void => {
    document.body.innerHTML = '<a id="t" href="#"><span></span></a>';
    const result: KeyboardCheckResult = checkFocusStopRendered(collapse("t"));
    expect(result.passed).toBe(false);
    expect(result.wcagGuideline).toBe("2.4.7");
    expect(result.severity).toBe("Critical");
  });

  it("passes when the content of a collapsed element is rendered", (): void => {
    document.body.innerHTML = '<a id="t" href="#"><img id="i" alt="x"></a>';
    const target: HTMLElement = document.getElementById("t")!;
    target.getBoundingClientRect = (): DOMRect =>
      ({
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
      }) as DOMRect;
    expect(checkFocusStopRendered(target).passed).toBe(true);
  });

  it("does not judge a document that has no layout", (): void => {
    vi.restoreAllMocks();
    document.body.innerHTML = '<a id="t" href="#">x</a>';
    expect(checkFocusStopRendered(document.getElementById("t")!).passed).toBe(
      true,
    );
  });
});

describe("runKeyboardChecks", (): void => {
  it("reports an empty lightbox shell left in the focus order", (): void => {
    document.body.innerHTML =
      '<div aria-hidden="true"><a id="close" href="#" tabindex="1"><span></span></a></div>' +
      '<a id="ok" href="#">Home</a>';
    collapse("close");
    const results: KeyboardCheckResult[] = runKeyboardChecks(document);
    expect(failuresFor(results, "close")).toEqual(["4.1.2", "2.4.3", "2.4.7"]);
    expect(failuresFor(results, "ok")).toEqual([]);
  });

  it("skips elements that cannot take keyboard focus", (): void => {
    document.body.innerHTML =
      '<div aria-hidden="true">' +
      '<a id="neg" href="#" tabindex="-1">a</a>' +
      '<button id="off" disabled>b</button>' +
      '<a id="gone" href="#" style="display:none">c</a>' +
      '<div inert><a id="inert" href="#">d</a></div>' +
      "</div>";
    expect(runKeyboardChecks(document)).toEqual([]);
  });
});

describe("scanner reports keyboard issues", (): void => {
  it("adds them to the report with their level and severity", async (): Promise<void> => {
    document.body.innerHTML =
      '<div aria-hidden="true"><a id="close" href="#" tabindex="2">Close</a></div>';
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: true,
      logResults: false,
    });
    const report: ScanReport = await scanner.scan();
    const hidden: AccessibilityIssue | undefined = report.issues.find(
      (issue: AccessibilityIssue): boolean =>
        issue.wcagGuideline === "4.1.2" &&
        issue.message.includes("aria-hidden"),
    );
    const order: AccessibilityIssue | undefined = report.issues.find(
      (issue: AccessibilityIssue): boolean => issue.wcagGuideline === "2.4.3",
    );
    expect(hidden?.severity).toBe("Critical");
    expect(hidden?.wcagLevel).toBe("A");
    expect(hidden?.wcagPrinciple).toBe("Robust");
    expect(hidden?.isAutofixed).toBe(false);
    expect(order?.severity).toBe("Moderate");
    expect(report.keyboardResults?.length).toBe(3);
    expect(document.getElementById("close")!.getAttribute("tabindex")).toBe(
      "2",
    );
  });
});
