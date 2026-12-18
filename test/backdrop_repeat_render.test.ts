import { describe, expect, it } from "vitest";

import { drawImageLayer, type LayerStyle } from "../src/rules/backdrop-render";
import type { BoxRect } from "../src/rules/visibility";

interface Painted {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Transform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

const createRecordingContext = (): {
  context: CanvasRenderingContext2D;
  painted: Painted[];
} => {
  const painted: Painted[] = [];
  const saved: Transform[] = [];
  let transform: Transform = { x: 0, y: 0, scaleX: 1, scaleY: 1 };
  const paint = (
    left: number,
    top: number,
    width: number,
    height: number,
  ): void => {
    painted.push({
      left: transform.x + left * transform.scaleX,
      top: transform.y + top * transform.scaleY,
      right: transform.x + (left + width) * transform.scaleX,
      bottom: transform.y + (top + height) * transform.scaleY,
    });
  };
  const context: Record<string, unknown> = {
    fillStyle: "",
    save: (): void => {
      saved.push({ ...transform });
    },
    restore: (): void => {
      transform = saved.pop() ?? transform;
    },
    translate: (x: number, y: number): void => {
      transform = {
        ...transform,
        x: transform.x + x * transform.scaleX,
        y: transform.y + y * transform.scaleY,
      };
    },
    scale: (x: number, y: number): void => {
      transform = {
        ...transform,
        scaleX: transform.scaleX * x,
        scaleY: transform.scaleY * y,
      };
    },
    createPattern: (): object => ({}),
    fillRect: paint,
    drawImage: (
      _image: unknown,
      left: number,
      top: number,
      width: number,
      height: number,
    ): void => {
      paint(left, top, width, height);
    },
  };
  return {
    context: context as unknown as CanvasRenderingContext2D,
    painted,
  };
};

const isPainted = (painted: Painted[], x: number, y: number): boolean =>
  painted.some(
    (area: Painted): boolean =>
      x >= area.left && x < area.right && y >= area.top && y < area.bottom,
  );

const boxOf = (width: number, height: number): BoxRect => ({
  left: 0,
  top: 0,
  right: width,
  bottom: height,
  width,
  height,
});

const imageOf = (width: number, height: number): HTMLImageElement =>
  ({ naturalWidth: width, naturalHeight: height }) as HTMLImageElement;

const layerOf = (repeat: string, position: string = "0% 0%"): LayerStyle => ({
  image: 'url("tile.png")',
  size: "auto",
  position,
  repeat,
});

describe("repeated background image rendering", (): void => {
  it("covers a wide box with a small repeated tile", (): void => {
    const { context, painted } = createRecordingContext();
    drawImageLayer(
      context,
      layerOf("repeat"),
      imageOf(8, 8),
      boxOf(1200, 40),
      0.2,
    );
    expect(isPainted(painted, 0.5, 0.5)).toBe(true);
    expect(isPainted(painted, 120, 4)).toBe(true);
    expect(isPainted(painted, 239.5, 7.5)).toBe(true);
  });

  it("keeps a tile repeated along one axis inside its row", (): void => {
    const { context, painted } = createRecordingContext();
    drawImageLayer(
      context,
      layerOf("repeat-x", "0px 10px"),
      imageOf(8, 8),
      boxOf(1200, 40),
      1,
    );
    expect(isPainted(painted, 1199, 14)).toBe(true);
    expect(isPainted(painted, 600, 5)).toBe(false);
    expect(isPainted(painted, 600, 30)).toBe(false);
  });

  it("draws a single image once when it does not repeat", (): void => {
    const { context, painted } = createRecordingContext();
    drawImageLayer(
      context,
      layerOf("no-repeat"),
      imageOf(8, 8),
      boxOf(1200, 40),
      1,
    );
    expect(painted).toHaveLength(1);
    expect(isPainted(painted, 4, 4)).toBe(true);
    expect(isPainted(painted, 20, 4)).toBe(false);
  });
});
