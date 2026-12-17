import { vi } from "vitest";

const BASE_SIZE_PX = 10 as const;

const readSize = (
  style: CSSStyleDeclaration | undefined,
  size: string,
  minimum: string,
): number => {
  const declared: number = parseFloat(style?.getPropertyValue(size) ?? "");
  const floor: number = parseFloat(style?.getPropertyValue(minimum) ?? "");
  return Math.max(
    Number.isFinite(declared) ? declared : BASE_SIZE_PX,
    Number.isFinite(floor) ? floor : 0,
  );
};

export const mockLayout = (): void => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element): DOMRect {
      const style: CSSStyleDeclaration | undefined = (
        this as Partial<ElementCSSInlineStyle>
      ).style;
      const width: number = readSize(style, "width", "min-width");
      const height: number = readSize(style, "height", "min-height");
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: width,
        bottom: height,
        width,
        height,
        toJSON: (): string => "",
      };
    },
  );
};

export const mockFixedLayout = (sizePx: number = BASE_SIZE_PX): void => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    (): DOMRect => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: sizePx,
      bottom: sizePx,
      width: sizePx,
      height: sizePx,
      toJSON: (): string => "",
    }),
  );
};
