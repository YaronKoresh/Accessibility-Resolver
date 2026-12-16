import { describe, expect, it } from "vitest";

import {
  hasFocusInLastCompound,
  hasNegatedFocus,
  stripTrailingPseudoElement,
} from "../src/rules/focus-style";
import { splitStylePriority } from "../src/utils/fix-record";

const OLD_TRAILING: RegExp =
  /(?:::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter))$/i;
const OLD_NEGATED: RegExp = /:not\([^)]*:focus/;
const OLD_LAST_COMPOUND: RegExp = /:focus(?:-visible)?(?![-\w])(?=[^\s>+~]*$)/;

const SELECTORS: string[] = [
  "a",
  "a:focus",
  "a:focus-visible",
  "a:focus-within",
  "a:focus span",
  "a:focus > span",
  ".x a:focus",
  "a:focus::after",
  "a:focus:before",
  "a:focus:BEFORE",
  "button:focus-visible::part(label)",
  "a::slotted(:not(.a))",
  "a:not(:focus)",
  "a:focus:not(:focus-visible)",
  "a:not(.b):focus",
  "a:not(.b) :focus",
  "::after",
  ":before",
  "a::",
  "a:(",
  "a)",
  "",
];

const timed = (run: () => void): number => {
  const started: number = performance.now();
  run();
  return performance.now() - started;
};

describe("selector helpers match the patterns they replace", (): void => {
  it.each(SELECTORS)("%s", (selector: string): void => {
    expect(stripTrailingPseudoElement(selector)).toBe(
      selector.replace(OLD_TRAILING, ""),
    );
    expect(hasNegatedFocus(selector)).toBe(OLD_NEGATED.test(selector));
    expect(hasFocusInLastCompound(selector)).toBe(
      OLD_LAST_COMPOUND.test(selector),
    );
  });
});

describe("parsing stays linear on hostile input", (): void => {
  it("handles long repeated prefixes quickly", (): void => {
    const pseudo: string = "::-(".repeat(50000);
    const negation: string = ":not(".repeat(50000);
    const focus: string = ":focus".repeat(50000) + " a";
    const spaces: string = `${" ".repeat(100000)}x`;
    const elapsed: number = timed((): void => {
      stripTrailingPseudoElement(pseudo);
      hasNegatedFocus(negation);
      hasFocusInLastCompound(focus);
      splitStylePriority(spaces);
    });
    expect(elapsed).toBeLessThan(500);
  });
});

describe("splitStylePriority", (): void => {
  it("splits !important as before", (): void => {
    expect(splitStylePriority("24px !important")).toEqual({
      value: "24px",
      priority: "important",
    });
    expect(splitStylePriority("24px ! IMPORTANT ")).toEqual({
      value: "24px",
      priority: "important",
    });
    expect(splitStylePriority(" red ")).toEqual({ value: "red", priority: "" });
    expect(splitStylePriority("important")).toEqual({
      value: "important",
      priority: "",
    });
  });
});
