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
  type ARIAValidationResult,
  repairARIAReference,
  validateAriaLabelledby,
  validateARIAReference,
} from "../src/core/aria-validator";

beforeAll((): void => {
  const dom: JSDOM = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("ShadowRoot", dom.window.ShadowRoot);
  vi.stubGlobal("CSS", { escape: (value: string): string => value });
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

let shadow: ShadowRoot;

beforeEach((): void => {
  document.body.innerHTML =
    "<span id='outside'>Outside</span><div id='host'></div>";
  shadow = document.getElementById("host")!.attachShadow({ mode: "open" });
  shadow.innerHTML =
    "<span id='inside'>Inside</span><button aria-labelledby='inside outside'></button>";
});

describe("ARIA references across a shadow boundary", (): void => {
  it("reports ids outside the shadow root as unreachable", (): void => {
    const result: ARIAValidationResult = validateARIAReference(
      shadow.querySelector("button")!,
      "aria-labelledby",
    );
    expect(result.isValid).toBe(false);
    expect(result.foundIds).toEqual(["inside"]);
    expect(result.unreachableIds).toEqual(["outside"]);
    expect(result.missingIds).toEqual([]);
    expect(result.crossesShadowBoundary).toBe(true);
    expect(result.errorMessage).toContain("outside its shadow root");
  });

  it("drops unreachable ids when repairing", (): void => {
    const button: Element = shadow.querySelector("button")!;
    expect(repairARIAReference(button, "aria-labelledby")).toBe("inside");
    expect(button.getAttribute("aria-labelledby")).toBe("inside");
  });

  it("builds the label text only from reachable ids", (): void => {
    const label: { isValid: boolean; text: string; missingIds: string[] } =
      validateAriaLabelledby(shadow.querySelector("button")!);
    expect(label.text).toBe("Inside");
    expect(label.missingIds).toEqual(["outside"]);
    expect(label.isValid).toBe(false);
  });

  it("keeps document references valid outside shadow roots", (): void => {
    document.body.insertAdjacentHTML(
      "beforeend",
      "<button id='light' aria-labelledby='outside'></button>",
    );
    const result: ARIAValidationResult = validateARIAReference(
      document.getElementById("light")!,
      "aria-labelledby",
    );
    expect(result.isValid).toBe(true);
    expect(result.unreachableIds).toEqual([]);
  });
});
