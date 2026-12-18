import { describe, expect, it } from "vitest";

import {
  type RenderedBackdrop,
  sampleRegions,
} from "../src/rules/backdrop-render";
import type { BoxRect } from "../src/rules/visibility";
import type { RGBAColor } from "../src/utils";

const SIDE = 100 as const;

const createSplitBackdrop = (): RenderedBackdrop => {
  const data: Uint8ClampedArray = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y: number = 0; y < SIDE; y++) {
    for (let x: number = 0; x < SIDE; x++) {
      const shade: number = y < SIDE / 2 ? 255 : 20;
      data.set([shade, shade, shade, 255], (y * SIDE + x) * 4);
    }
  }
  return { data, width: SIDE, height: SIDE, scale: 1 };
};

const boxOf = (top: number, bottom: number): BoxRect => ({
  left: 0,
  top,
  right: SIDE,
  bottom,
  width: SIDE,
  height: bottom - top,
});

describe("sampling behind the text lines", (): void => {
  it("reads only the area the lines cover", (): void => {
    const colors: RGBAColor[] | null = sampleRegions(
      createSplitBackdrop(),
      boxOf(0, SIDE),
      [boxOf(60, 75), boxOf(80, 95)],
    );
    expect(colors).toEqual([
      [20, 20, 20, 1],
      [20, 20, 20, 1],
    ]);
  });

  it("keeps the darkest and lightest of all lines", (): void => {
    const colors: RGBAColor[] | null = sampleRegions(
      createSplitBackdrop(),
      boxOf(0, SIDE),
      [boxOf(10, 25), boxOf(80, 95)],
    );
    expect(colors).toEqual([
      [20, 20, 20, 1],
      [255, 255, 255, 1],
    ]);
  });

  it("returns nothing when no line is over the layer", (): void => {
    expect(
      sampleRegions(createSplitBackdrop(), boxOf(0, SIDE), [boxOf(200, 220)]),
    ).toBeNull();
  });
});
