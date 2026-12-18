import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  type LayerStyle,
  readOverlayLayers,
} from "../src/rules/backdrop-render";

const GRADIENT =
  "linear-gradient(rgba(36, 36, 36, 0), rgba(42, 42, 42, 0.8))" as const;

let pseudoStyles: Record<string, Partial<CSSStyleDeclaration>> = {};

const covering = (
  extra: Partial<CSSStyleDeclaration>,
): Partial<CSSStyleDeclaration> => ({
  content: '""',
  display: "block",
  visibility: "visible",
  position: "absolute",
  top: "0px",
  right: "0px",
  bottom: "0px",
  left: "0px",
  opacity: "1",
  zIndex: "auto",
  backgroundImage: "none",
  backgroundColor: "rgba(0, 0, 0, 0)",
  ...extra,
});

beforeAll((): void => {
  const dom: JSDOM = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("window", {
    getComputedStyle: (
      element: Element,
      pseudo?: string,
    ): Partial<CSSStyleDeclaration> =>
      pseudo
        ? (pseudoStyles[pseudo] ?? { content: "none" })
        : dom.window.getComputedStyle(element),
  });
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

const read = (
  styles: Record<string, Partial<CSSStyleDeclaration>>,
): LayerStyle[] => {
  pseudoStyles = styles;
  return readOverlayLayers(document.createElement("figure"));
};

describe("overlay layers above a background image", (): void => {
  it("reads a gradient that covers the whole element", (): void => {
    const layers: LayerStyle[] = read({
      "::before": covering({ backgroundImage: GRADIENT }),
    });
    expect(layers.map((layer: LayerStyle): string => layer.image)).toEqual([
      GRADIENT,
    ]);
  });

  it("reads a translucent color as a flat layer", (): void => {
    const layers: LayerStyle[] = read({
      "::after": covering({ backgroundColor: "rgba(0, 0, 0, 0.6)" }),
    });
    expect(layers.length).toBe(1);
    expect(layers[0].image).toContain("rgba(0, 0, 0, 0.6)");
  });

  it("puts the later overlay on top", (): void => {
    const layers: LayerStyle[] = read({
      "::before": covering({ backgroundImage: GRADIENT }),
      "::after": covering({ backgroundColor: "rgba(0, 0, 0, 0.6)" }),
    });
    expect(layers.length).toBe(2);
    expect(layers[1].image).toBe(GRADIENT);
  });

  it("ignores an overlay that covers only a part", (): void => {
    expect(
      read({
        "::before": covering({ backgroundImage: GRADIENT, top: "40px" }),
      }),
    ).toEqual([]);
  });

  it("ignores an element without overlays", (): void => {
    expect(read({})).toEqual([]);
  });
});
