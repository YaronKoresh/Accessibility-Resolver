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
import { getBackdrop } from "../src/rules/backdrop";
import {
  clearFocusProbeCache,
  probeFocus,
  setFocusProbeEnabled,
} from "../src/rules/focus-probe";
import { checkFocusStopRendered } from "../src/rules/keyboard";
import {
  checkFocusAppearance,
  checkFocusVisible,
  type FocusAppearanceCheckResult,
} from "../src/rules/wcag22";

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
  setFocusProbeEnabled(true);
  clearFocusProbeCache();
  mockFixedLayout(40);
});

afterEach((): void => {
  vi.restoreAllMocks();
});

const page = (css: string, html: string): HTMLElement => {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = html;
  return document.getElementById("target")!;
};

const BUTTON = "<button id='target' class='b'>Go</button>" as const;

const styleOnFocus = (target: HTMLElement, css: string): void => {
  target.addEventListener("focus", (): void => {
    target.style.cssText = css;
  });
  target.addEventListener("blur", (): void => {
    target.style.cssText = "";
  });
};

describe("focus indicator set by script", (): void => {
  it("is found by focusing the element", (): void => {
    const target: HTMLElement = page(".b{outline:none}", BUTTON);
    styleOnFocus(target, "outline: 3px solid rgb(0, 0, 0)");
    expect(checkFocusVisible(target).passed).toBe(true);
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.passed).toBe(true);
    expect(result.measurements?.outlineWidth).toBe(3);
    expect(document.activeElement).toBe(document.body);
    expect(target.style.cssText).toBe("");
  });

  it("does not accept a script that removes the outline", (): void => {
    const target: HTMLElement = page("", BUTTON);
    target.style.outline = "2px solid rgb(0, 0, 0)";
    target.addEventListener("focus", (): void => {
      target.style.outline = "0px none";
    });
    expect(probeFocus(target)?.hasIndicator).toBe(false);
  });

  it("is not probed while the user has focus somewhere else", (): void => {
    const target: HTMLElement = page(
      ".b{outline:none}",
      `${BUTTON}<input id='busy'>`,
    );
    styleOnFocus(target, "outline: 3px solid rgb(0, 0, 0)");
    const busy: HTMLElement = document.getElementById("busy")!;
    busy.focus();
    expect(checkFocusVisible(target).passed).toBe(false);
    expect(document.activeElement).toBe(busy);
  });

  it("is not probed when probing is turned off", (): void => {
    const target: HTMLElement = page(".b{outline:none}", BUTTON);
    styleOnFocus(target, "outline: 3px solid rgb(0, 0, 0)");
    setFocusProbeEnabled(false);
    expect(checkFocusVisible(target).passed).toBe(false);
  });

  it("probes an element once", (): void => {
    const target: HTMLElement = page(".b{outline:none}", BUTTON);
    const focus: ReturnType<typeof vi.spyOn> = vi.spyOn(target, "focus");
    checkFocusVisible(target);
    checkFocusVisible(target);
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe("focus stop that is rendered only while focused", (): void => {
  const collapseUnlessFocused = (target: HTMLElement): void => {
    target.getBoundingClientRect = (): DOMRect => {
      const size: number = document.activeElement === target ? 40 : 0;
      return {
        left: 0,
        top: 0,
        right: size,
        bottom: size,
        width: size,
        height: size,
      } as DOMRect;
    };
  };

  it("passes a skip link that gets its box on focus", (): void => {
    const target: HTMLElement = page("", "<a id='target' href='#main'></a>");
    collapseUnlessFocused(target);
    expect(checkFocusStopRendered(target).passed).toBe(true);
  });

  it("fails it when probing is turned off", (): void => {
    const target: HTMLElement = page("", "<a id='target' href='#main'></a>");
    collapseUnlessFocused(target);
    setFocusProbeEnabled(false);
    expect(checkFocusStopRendered(target).passed).toBe(false);
  });
});

describe("backdrop with a background image", (): void => {
  it("uses every color stop of a gradient", (): void => {
    const target: HTMLElement = page(
      "",
      `<div style='background-image:linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255))'>${BUTTON}</div>`,
    );
    expect(getBackdrop(target.parentElement!)).toMatchObject({
      colors: [
        [0, 0, 0, 1],
        [255, 255, 255, 1],
      ],
      hasImage: true,
      isImageMeasured: true,
      isExact: false,
    });
  });

  it("fails an outline that disappears on one end of a gradient", (): void => {
    const target: HTMLElement = page(
      ".b:focus-visible{outline:2px solid rgb(0, 0, 0);outline-offset:2px}",
      `<div style='background-image:linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255))'>${BUTTON}</div>`,
    );
    const result: FocusAppearanceCheckResult = checkFocusAppearance(target);
    expect(result.passed).toBe(false);
    expect(result.measurements?.contrastRatio).toBeCloseTo(1, 1);
    expect(result.recommendation).toContain("background image or gradient");
  });

  it("says so when an image cannot be read", (): void => {
    const target: HTMLElement = page(
      ".b:focus-visible{outline:2px solid rgb(255, 255, 255);outline-offset:2px}",
      `<div style='background-image:url(hero.jpg)'>${BUTTON}</div>`,
    );
    const backdrop: ReturnType<typeof getBackdrop> = getBackdrop(
      target.parentElement!,
    );
    expect(backdrop.hasImage).toBe(true);
    expect(backdrop.isImageMeasured).toBe(false);
    expect(checkFocusAppearance(target).recommendation).toContain(
      "could not be read",
    );
  });

  it("blends a translucent layer over the image colors", (): void => {
    const target: HTMLElement = page(
      "",
      "<div style='background-image:linear-gradient(rgb(0, 0, 0), rgb(0, 0, 0))'>" +
        "<div id='target' style='background-color:rgba(255, 255, 255, 0.5)'></div></div>",
    );
    const channel: number = getBackdrop(target).colors[0][0];
    expect(channel).toBeGreaterThan(120);
    expect(channel).toBeLessThan(135);
  });
});

describe("scan of a page in motion", (): void => {
  const slide = (stepsLeft: { value: number }): void => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      (): DOMRect => {
        const left: number = stepsLeft.value;
        if (stepsLeft.value > 0) stepsLeft.value -= 1;
        return {
          left,
          top: 0,
          right: left + 40,
          bottom: 40,
          width: 40,
          height: 40,
        } as DOMRect;
      },
    );
  };

  it("waits until the targets stop moving", async (): Promise<void> => {
    document.body.innerHTML = "<button>Go</button>";
    const stepsLeft: { value: number } = { value: 6 };
    slide(stepsLeft);
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
    });
    await scanner.scan();
    expect(stepsLeft.value).toBe(0);
  });

  it("does not wait when waitForMotion is off", async (): Promise<void> => {
    document.body.innerHTML = "<button>Go</button>";
    const stepsLeft: { value: number } = { value: 400 };
    slide(stepsLeft);
    const scanner: AccessibilityScanner = new AccessibilityScanner({
      autoFix: false,
      logResults: false,
      waitForMotion: false,
    });
    const started: number = Date.now();
    await scanner.scan();
    expect(Date.now() - started).toBeLessThan(140);
  });
});

describe("focus ring drawn by the browser", (): void => {
  const check = (style: string): FocusAppearanceCheckResult =>
    checkFocusAppearance(
      page("", `<button id='target' style='${style}'>Go</button>`),
    );

  it("accepts the default ring, which browsers paint thicker than its declared width", (): void => {
    const ring: FocusAppearanceCheckResult = check(
      "outline-width: 1px; outline-style: auto; outline-color: rgb(16, 16, 16)",
    );
    expect(ring.passed).toBe(true);
    expect(ring.measurements?.outlineWidth).toBeGreaterThanOrEqual(2);
  });

  it("still reports a default ring with too little contrast", (): void => {
    expect(
      check(
        "outline-width: 1px; outline-style: auto; outline-color: rgb(240, 240, 240)",
      ).passed,
    ).toBe(false);
  });

  it("still reports a thin outline the page draws itself", (): void => {
    expect(
      check(
        "outline-width: 1px; outline-style: solid; outline-color: rgb(16, 16, 16)",
      ).passed,
    ).toBe(false);
  });

  it("does not invent a ring when the width is zero", (): void => {
    expect(
      check(
        "outline-width: 0px; outline-style: auto; outline-color: rgb(16, 16, 16)",
      ).passed,
    ).toBe(false);
  });
});

describe("browser focus ring that cannot be probed", (): void => {
  it("is not reported when probing is turned off", (): void => {
    setFocusProbeEnabled(false);
    const result: FocusAppearanceCheckResult = checkFocusAppearance(
      page("", BUTTON),
    );
    expect(result.passed).toBe(true);
    expect(result.message).toContain("Browser default focus ring");
  });

  it("is not reported while the user has the focus elsewhere", (): void => {
    const target: HTMLElement = page(
      "",
      `<button id='other'>Other</button>${BUTTON}`,
    );
    document.getElementById("other")!.focus();
    expect(checkFocusAppearance(target).passed).toBe(true);
    expect(document.activeElement?.id).toBe("other");
  });

  it("is still reported when the page removes the outline", (): void => {
    setFocusProbeEnabled(false);
    expect(checkFocusAppearance(page(".b{outline:none}", BUTTON)).passed).toBe(
      false,
    );
  });

  it("is still measured when the page styles the focus itself", (): void => {
    setFocusProbeEnabled(false);
    const result: FocusAppearanceCheckResult = checkFocusAppearance(
      page(".b:focus{outline:1px solid rgb(0, 0, 0)}", BUTTON),
    );
    expect(result.passed).toBe(false);
    expect(result.measurements?.outlineWidth).toBe(1);
  });

  it("is still reported when focusing the element shows no ring", (): void => {
    const result: FocusAppearanceCheckResult = checkFocusAppearance(
      page("", BUTTON),
    );
    expect(result.passed).toBe(false);
  });
});
