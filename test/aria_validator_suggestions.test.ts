import { JSDOM } from "jsdom";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";

import {
  type ARIAValidationReport,
  type ARIAValidationResult,
  describeARIATarget,
  suggestARIATarget,
  validateARIAReference,
  validateARIAReferences,
} from "../src/core/aria-validator";
import {
  type AccessibilityIssue,
  AccessibilityScanner,
  type ScanReport,
} from "../src/core/scanner";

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
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

const scanARIAIssues = async (): Promise<AccessibilityIssue[]> => {
  const scanner: AccessibilityScanner = new AccessibilityScanner({
    autoFix: false,
    logResults: false,
  });
  const report: ScanReport = await scanner.scan();
  return report.issues.filter(
    (issue: AccessibilityIssue): boolean =>
      issue.wcagGuideline === "4.1.2" &&
      !issue.message.includes("no accessible name"),
  );
};

describe("aria-expanded state on invalid ARIA references", (): void => {
  it("records false and says so in the message", (): void => {
    document.body.innerHTML =
      '<input id="box" role="combobox" aria-expanded="false" aria-controls="combobox-list">';
    const result: ARIAValidationResult = validateARIAReference(
      document.getElementById("box")!,
      "aria-controls",
    );
    expect(result.expanded).toBe(false);
    expect(result.errorMessage).toBe(
      'ARIA reference "aria-controls" points to non-existent ID(s): combobox-list (aria-expanded="false")',
    );
  });

  it("records true and says so in the message", (): void => {
    document.body.innerHTML =
      '<input id="box" role="combobox" aria-expanded="true" aria-controls="combobox-list">';
    const result: ARIAValidationResult = validateARIAReference(
      document.getElementById("box")!,
      "aria-controls",
    );
    expect(result.expanded).toBe(true);
    expect(result.errorMessage).toContain('(aria-expanded="true")');
  });

  it("records null and leaves the message alone when the attribute is absent or has another value", (): void => {
    document.body.innerHTML =
      '<input id="absent" aria-controls="nothing-here"><input id="other" aria-expanded="mixed" aria-controls="nothing-here">';
    for (const id of ["absent", "other"]) {
      const result: ARIAValidationResult = validateARIAReference(
        document.getElementById(id)!,
        "aria-controls",
      );
      expect(result.expanded).toBeNull();
      expect(result.errorMessage).toBe(
        'ARIA reference "aria-controls" points to non-existent ID(s): nothing-here',
      );
    }
  });
});

describe("severity of invalid ARIA references in a scan", (): void => {
  it("logs collapsed aria-controls and aria-activedescendant as Minor", async (): Promise<void> => {
    document.body.innerHTML =
      '<input role="combobox" aria-expanded="false" aria-controls="zzz-one" aria-activedescendant="zzz-two">';
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues).toHaveLength(2);
    expect(
      issues.map((issue: AccessibilityIssue): string => issue.severity),
    ).toEqual(["Minor", "Minor"]);
  });

  it("logs expanded, unknown and other attributes as Moderate", async (): Promise<void> => {
    document.body.innerHTML =
      '<input role="combobox" aria-expanded="true" aria-controls="zzz-one">' +
      '<input aria-controls="zzz-two">' +
      '<input aria-expanded="false" aria-owns="zzz-three">' +
      '<input aria-expanded="false" aria-labelledby="zzz-four">';
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues).toHaveLength(4);
    expect(
      issues.every(
        (issue: AccessibilityIssue): boolean => issue.severity === "Moderate",
      ),
    ).toBe(true);
  });

  it("keeps Moderate for a collapsed element whose target is outside its shadow root", async (): Promise<void> => {
    document.body.innerHTML = '<ul id="outer-list"></ul><div id="host"></div>';
    const shadow: ShadowRoot = document
      .getElementById("host")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML =
      '<input role="combobox" aria-expanded="false" aria-controls="outer-list">';
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe("Moderate");
  });
});

describe("suggestARIATarget", (): void => {
  it("suggests an element with a near-matching id", (): void => {
    document.body.innerHTML =
      '<input id="box" aria-controls="combobox-list"><ul id="EW-Combobox-List"></ul>';
    const box: Element = document.getElementById("box")!;
    const result: ARIAValidationResult = validateARIAReference(
      box,
      "aria-controls",
    );
    expect(result.suggestions["combobox-list"]).toBe(
      document.getElementById("EW-Combobox-List"),
    );
    expect(suggestARIATarget(box, "aria-labelledby", "combobox-list")).toBe(
      document.getElementById("EW-Combobox-List"),
    );
  });

  it("suggests an element with a matching class token", (): void => {
    document.body.innerHTML =
      '<input id="box" aria-controls="combobox-list"><ul class="plain ew-combobox-list"></ul><ol class="combobox-list"></ol>';
    const box: Element = document.getElementById("box")!;
    expect(suggestARIATarget(box, "aria-controls", "combobox-list")).toBe(
      document.querySelector("ol"),
    );
    document.querySelector("ol")!.remove();
    expect(suggestARIATarget(box, "aria-controls", "combobox-list")).toBe(
      document.querySelector("ul"),
    );
  });

  it("prefers an id match over a class match", (): void => {
    document.body.innerHTML =
      '<input id="box" aria-controls="combobox-list"><ul class="combobox-list"></ul><ul id="my-combobox-list"></ul>';
    expect(
      suggestARIATarget(
        document.getElementById("box")!,
        "aria-controls",
        "combobox-list",
      ),
    ).toBe(document.getElementById("my-combobox-list"));
  });

  it("suggests the nearest element with the popup role", (): void => {
    document.body.innerHTML =
      '<ul role="listbox" data-name="before"></ul>' +
      '<div><input id="box" role="combobox" aria-controls="zzz"><span><ul role="listbox" data-name="after"></ul></span></div>' +
      '<ul role="listbox" data-name="far"></ul>';
    const box: Element = document.getElementById("box")!;
    for (const attribute of [
      "aria-controls",
      "aria-owns",
      "aria-activedescendant",
    ]) {
      expect(suggestARIATarget(box, attribute, "zzz")).toBe(
        document.querySelector('[data-name="after"]'),
      );
    }
    document.querySelector('[data-name="after"]')!.remove();
    expect(suggestARIATarget(box, "aria-controls", "zzz")).toBe(
      document.querySelector('[data-name="far"]'),
    );
    document.querySelector('[data-name="far"]')!.remove();
    expect(suggestARIATarget(box, "aria-controls", "zzz")).toBe(
      document.querySelector('[data-name="before"]'),
    );
  });

  it("uses aria-haspopup to pick the popup role", (): void => {
    document.body.innerHTML =
      '<button id="trigger" role="combobox" aria-haspopup="menu" aria-controls="zzz"></button><ul role="listbox"></ul><ul role="menu"></ul>';
    expect(
      suggestARIATarget(
        document.getElementById("trigger")!,
        "aria-controls",
        "zzz",
      ),
    ).toBe(document.querySelector('[role="menu"]'));
  });

  it("does not use the popup role for other attributes", (): void => {
    document.body.innerHTML =
      '<input id="box" role="combobox" aria-describedby="zzz"><ul role="listbox"></ul>';
    const result: ARIAValidationResult = validateARIAReference(
      document.getElementById("box")!,
      "aria-describedby",
    );
    expect(result.suggestions).toEqual({});
  });

  it("suggests nothing when nothing is close", (): void => {
    document.body.innerHTML =
      '<input id="box" aria-controls="combobox-list"><ul id="menu" class="nav"></ul><p id="co" class="li"></p>';
    const result: ARIAValidationResult = validateARIAReference(
      document.getElementById("box")!,
      "aria-controls",
    );
    expect(result.missingIds).toEqual(["combobox-list"]);
    expect(result.suggestions).toEqual({});
  });

  it("never suggests the referencing element", (): void => {
    document.body.innerHTML =
      '<div id="combobox-list-trigger" class="combobox-list" role="listbox" aria-haspopup="listbox" aria-controls="combobox-list"></div>';
    expect(
      suggestARIATarget(
        document.getElementById("combobox-list-trigger")!,
        "aria-controls",
        "combobox-list",
      ),
    ).toBeNull();
  });

  it("stays inside the open shadow root of the referencing element", (): void => {
    document.body.innerHTML =
      '<ul id="outer-combobox-list" class="combobox-list" role="listbox"></ul><div id="host"></div><div id="empty-host"></div>';
    const shadow: ShadowRoot = document
      .getElementById("host")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML =
      '<input role="combobox" aria-controls="combobox-list"><ul class="inner-combobox-list"></ul>';
    const inner: ARIAValidationResult = validateARIAReference(
      shadow.querySelector("input")!,
      "aria-controls",
    );
    expect(inner.suggestions["combobox-list"]).toBe(shadow.querySelector("ul"));

    const emptyShadow: ShadowRoot = document
      .getElementById("empty-host")!
      .attachShadow({ mode: "open" });
    emptyShadow.innerHTML =
      '<input role="combobox" aria-controls="combobox-list">';
    const alone: ARIAValidationResult = validateARIAReference(
      emptyShadow.querySelector("input")!,
      "aria-controls",
    );
    expect(alone.missingIds).toEqual(["combobox-list"]);
    expect(alone.suggestions).toEqual({});
  });

  it("does not look into shadow roots from the document", (): void => {
    document.body.innerHTML =
      '<input id="box" aria-controls="combobox-list"><div id="host"></div>';
    document.getElementById("host")!.attachShadow({ mode: "open" }).innerHTML =
      '<ul id="ew-combobox-list"></ul>';
    expect(
      suggestARIATarget(
        document.getElementById("box")!,
        "aria-controls",
        "combobox-list",
      ),
    ).toBeNull();
  });
});

describe("suggestions in the scanner recommendation", (): void => {
  it("describes candidates by tag plus id, class or role", (): void => {
    document.body.innerHTML =
      '<ul id="a-list" class="b-list" role="listbox"></ul><ul class="b-list c" role="listbox"></ul><ul role="listbox"></ul><ul></ul>';
    expect(
      Array.from(document.querySelectorAll("ul")).map(describeARIATarget),
    ).toEqual([
      '<ul id="a-list">',
      '<ul class="b-list">',
      '<ul role="listbox">',
      "<ul>",
    ]);
  });

  it("appends a did-you-mean sentence and leaves the DOM unchanged", async (): Promise<void> => {
    document.body.innerHTML =
      '<input role="combobox" aria-expanded="true" aria-controls="combobox-list"><ul class="ew-combobox-list"></ul>';
    const before: string = document.body.innerHTML;
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues).toHaveLength(1);
    expect(issues[0].recommendation).toBe(
      'Ensure the element with id="combobox-list" exists in the DOM. Did you mean <ul class="ew-combobox-list">? Give it id="combobox-list".',
    );
    expect(document.body.innerHTML).toBe(before);
  });

  it("names the existing id when the candidate already has one", async (): Promise<void> => {
    document.body.innerHTML =
      '<input aria-controls="combobox-list"><ul id="ew-combobox-list"></ul>';
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues[0].recommendation).toContain(
      'Did you mean <ul id="ew-combobox-list">? Reference id="ew-combobox-list" or give it id="combobox-list".',
    );
  });

  it("adds no sentence when there is no suggestion", async (): Promise<void> => {
    document.body.innerHTML = '<input aria-controls="combobox-list">';
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues[0].recommendation).toBe(
      'Ensure the element with id="combobox-list" exists in the DOM.',
    );
  });

  it.each(["constructor", "toString", "hasOwnProperty", "__proto__"])(
    "scans a reference to the missing id %s without a suggestion",
    async (id: string): Promise<void> => {
      document.body.innerHTML = `<input role="combobox" aria-controls="${id}" aria-expanded="false">`;
      const issues: AccessibilityIssue[] = await scanARIAIssues();
      expect(issues).toHaveLength(1);
      expect(issues[0].recommendation).toBe(
        `Ensure the element with id="${id}" exists in the DOM.`,
      );
    },
  );

  it("keeps a suggestion for a missing id named like an object member", async (): Promise<void> => {
    document.body.innerHTML =
      '<input aria-controls="constructor"><ul class="constructor"></ul>';
    const result: ARIAValidationResult = validateARIAReference(
      document.querySelector("input")!,
      "aria-controls",
    );
    expect(Object.keys(result.suggestions)).toEqual(["constructor"]);
    const issues: AccessibilityIssue[] = await scanARIAIssues();
    expect(issues[0].recommendation).toContain(
      'Did you mean <ul class="constructor">? Give it id="constructor".',
    );
  });
});

describe("suggestion lookups in one validation pass", (): void => {
  it("reads the ids and classes of a root once for all missing ids", (): void => {
    document.body.innerHTML = `${Array.from(
      { length: 30 },
      (_: unknown, index: number): string =>
        `<button aria-describedby="absent-${index % 10}">b</button>`,
    ).join("")}<p id="other" class="thing">x</p>`;
    const query: MockInstance = vi.spyOn(document, "querySelectorAll");
    const report: ARIAValidationReport = validateARIAReferences(
      document,
      false,
    );
    const selectors: string[] = query.mock.calls.map(
      (call: unknown[]): string => String(call[0]),
    );
    query.mockRestore();
    expect(report.invalidCount).toBe(30);
    expect(
      selectors.filter((selector: string): boolean => selector === "[id]"),
    ).toHaveLength(1);
    expect(
      selectors.filter((selector: string): boolean => selector === "[class]"),
    ).toHaveLength(1);
  });

  it("gives the same suggestions as single lookups and never the element itself", (): void => {
    document.body.innerHTML =
      '<button id="menu-list-button" class="menu-list" aria-controls="menu-list">a</button><button aria-controls="menu-list">b</button><ul class="menu-list"></ul><ul id="my-menu-list"></ul>';
    const buttons: Element[] = Array.from(document.querySelectorAll("button"));
    const report: ARIAValidationReport = validateARIAReferences(
      document,
      false,
    );
    expect(report.results[0].suggestions["menu-list"]).toBe(
      document.getElementById("my-menu-list"),
    );
    expect(report.results[1].suggestions["menu-list"]).toBe(buttons[0]);
    expect(suggestARIATarget(buttons[0], "aria-controls", "menu-list")).toBe(
      document.getElementById("my-menu-list"),
    );
    expect(suggestARIATarget(buttons[1], "aria-controls", "menu-list")).toBe(
      buttons[0],
    );
  });

  it("does not keep the lookups after the pass", (): void => {
    document.body.innerHTML = '<button aria-controls="menu-list">a</button>';
    const button: Element = document.querySelector("button")!;
    expect(
      validateARIAReferences(document, false).results[0].suggestions,
    ).toEqual({});
    document.body.insertAdjacentHTML(
      "beforeend",
      '<ul class="menu-list"></ul>',
    );
    expect(suggestARIATarget(button, "aria-controls", "menu-list")).toBe(
      document.querySelector("ul"),
    );
    expect(
      validateARIAReferences(document, false).results[0].suggestions[
        "menu-list"
      ],
    ).toBe(document.querySelector("ul"));
  });
});

describe("suggestARIATarget prefers the popup role", (): void => {
  it("suggests the listbox rather than an option whose id contains the missing id", (): void => {
    document.body.innerHTML =
      '<input role="combobox" aria-controls="combobox-list" aria-label="l"><ul class="ew-combobox-list" role="listbox"><li id="combobox-list-AF" role="option">a</li></ul>';
    const input: Element = document.querySelector("input")!;
    const suggestion: Element | null = suggestARIATarget(
      input,
      "aria-controls",
      "combobox-list",
    );
    expect(suggestion?.tagName).toBe("UL");
  });
});
