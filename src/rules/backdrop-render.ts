import {
  getEffectiveBackgroundColorOfElement,
  parseCssColorString,
  type RGBAColor,
} from "../utils";

import type { BoxRect } from "./visibility";

export interface RenderedBackdrop {
  data: Uint8ClampedArray;

  width: number;

  height: number;

  scale: number;
}

interface RenderEntry {
  key: string;

  value: RenderedBackdrop | null | undefined;
}

export interface LayerStyle {
  image: string;

  size: string;

  position: string;

  repeat: string;
}

const MAX_CANVAS_SIDE_PX = 240 as const;
const MAX_TILES = 400 as const;
const MAX_SAMPLES_PER_AXIS = 20 as const;
const IMAGE_URL: RegExp = /^url\(\s*(["']?)(.*?)\1\s*\)$/i;

let renders: WeakMap<Element, RenderEntry> = new WeakMap<
  Element,
  RenderEntry
>();
const pendingRenders: Set<Promise<void>> = new Set<Promise<void>>();
let canRenderCache: boolean | null = null;

export const clearBackdropRenders = (): void => {
  renders = new WeakMap<Element, RenderEntry>();
  canRenderCache = null;
};

const canRender = (): boolean => {
  if (canRenderCache !== null) return canRenderCache;
  try {
    canRenderCache =
      typeof Image !== "undefined" &&
      document.createElement("canvas").getContext("2d") !== null;
  } catch {
    canRenderCache = false;
  }
  return canRenderCache;
};

export const splitTopLevel = (value: string): string[] => {
  const parts: string[] = [];
  let depth: number = 0;
  let current: string = "";
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
};

const pick = (values: string[], index: number, fallback: string): string =>
  values.length > 0 ? values[index % values.length] : fallback;

const readLayers = (style: CSSStyleDeclaration): LayerStyle[] => {
  const sizes: string[] = splitTopLevel(style.backgroundSize || "");
  const positions: string[] = splitTopLevel(style.backgroundPosition || "");
  const repeats: string[] = splitTopLevel(style.backgroundRepeat || "");
  return splitTopLevel(style.backgroundImage)
    .map((image: string, index: number): LayerStyle => ({
      image,
      size: pick(sizes, index, "auto"),
      position: pick(positions, index, "0% 0%"),
      repeat: pick(repeats, index, "repeat"),
    }))
    .filter((layer: LayerStyle): boolean => layer.image !== "none");
};

const loadImage = (source: string): Promise<HTMLImageElement | null> =>
  new Promise<HTMLImageElement | null>(
    (resolve: (image: HTMLImageElement | null) => void): void => {
      const image: HTMLImageElement = new Image();
      image.crossOrigin = "anonymous";
      image.onload = (): void => {
        resolve(image);
      };
      image.onerror = (): void => {
        resolve(null);
      };
      image.src = source;
    },
  );

const gradientSource = (
  layer: LayerStyle,
  width: number,
  height: number,
): string => {
  const style: string = [
    `width:${width}px`,
    `height:${height}px`,
    `background-image:${layer.image}`,
    `background-size:${layer.size}`,
    `background-position:${layer.position}`,
    `background-repeat:${layer.repeat}`,
  ]
    .join(";")
    .replace(/"/g, "'");
  const svg: string =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<foreignObject width="100%" height="100%">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="${style}"></div>` +
    `</foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const resolveLength = (
  token: string | undefined,
  available: number,
  natural: number,
): number | null => {
  if (!token || token === "auto") return null;
  const value: number = parseFloat(token);
  if (Number.isNaN(value)) return null;
  return token.endsWith("%") ? (available * value) / 100 : value || natural;
};

const resolveSize = (
  size: string,
  box: BoxRect,
  image: HTMLImageElement,
): [number, number] => {
  const naturalWidth: number = image.naturalWidth || box.width;
  const naturalHeight: number = image.naturalHeight || box.height;
  if (size === "cover" || size === "contain") {
    const fit: (a: number, b: number) => number =
      size === "cover" ? Math.max : Math.min;
    const ratio: number = fit(
      box.width / naturalWidth,
      box.height / naturalHeight,
    );
    return [naturalWidth * ratio, naturalHeight * ratio];
  }
  const tokens: string[] = size.split(/\s+/);
  const width: number | null = resolveLength(
    tokens[0],
    box.width,
    naturalWidth,
  );
  const height: number | null = resolveLength(
    tokens[1],
    box.height,
    naturalHeight,
  );
  if (width === null && height === null) return [naturalWidth, naturalHeight];
  if (width === null) {
    return [
      (naturalWidth * (height as number)) / naturalHeight,
      height as number,
    ];
  }
  if (height === null) return [width, (naturalHeight * width) / naturalWidth];
  return [width, height];
};

const resolveOffset = (
  token: string | undefined,
  available: number,
  drawn: number,
): number => {
  const value: number = parseFloat(token ?? "");
  if (Number.isNaN(value)) return (available - drawn) / 2;
  return (token as string).endsWith("%")
    ? ((available - drawn) * value) / 100
    : value;
};

const fillRepeatedLayer = (
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  tile: BoxRect,
  area: BoxRect,
  scale: number,
): boolean => {
  const naturalWidth: number = image.naturalWidth;
  const naturalHeight: number = image.naturalHeight;
  if (!naturalWidth || !naturalHeight) return false;
  if (typeof context.createPattern !== "function") return false;
  const pattern: CanvasPattern | null = context.createPattern(image, "repeat");
  if (!pattern) return false;
  const ratioX: number = tile.width / naturalWidth;
  const ratioY: number = tile.height / naturalHeight;
  context.save();
  context.translate(tile.left * scale, tile.top * scale);
  context.scale(ratioX * scale, ratioY * scale);
  context.fillStyle = pattern;
  context.fillRect(
    (area.left - tile.left) / ratioX,
    (area.top - tile.top) / ratioY,
    area.width / ratioX,
    area.height / ratioY,
  );
  context.restore();
  return true;
};

export const drawImageLayer = (
  context: CanvasRenderingContext2D,
  layer: LayerStyle,
  image: HTMLImageElement,
  box: BoxRect,
  scale: number,
): void => {
  const [width, height]: [number, number] = resolveSize(layer.size, box, image);
  if (width <= 0 || height <= 0) return;
  const positions: string[] = layer.position.split(/\s+/);
  const left: number = resolveOffset(positions[0], box.width, width);
  const top: number = resolveOffset(positions[1], box.height, height);
  const repeats: string[] = layer.repeat.split(/\s+/);
  const repeatsX: boolean =
    repeats[0] === "repeat" || repeats[0] === "repeat-x";
  const repeatsY: boolean =
    (repeats[1] ?? repeats[0]) === "repeat" || repeats[0] === "repeat-y";
  if (repeatsX || repeatsY) {
    const areaLeft: number = repeatsX ? 0 : left;
    const areaTop: number = repeatsY ? 0 : top;
    const areaWidth: number = repeatsX ? box.width : width;
    const areaHeight: number = repeatsY ? box.height : height;
    const isFilled: boolean = fillRepeatedLayer(
      context,
      image,
      {
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
      },
      {
        left: areaLeft,
        top: areaTop,
        right: areaLeft + areaWidth,
        bottom: areaTop + areaHeight,
        width: areaWidth,
        height: areaHeight,
      },
      scale,
    );
    if (isFilled) return;
  }
  const startX: number = repeatsX
    ? left - Math.ceil(left / width) * width
    : left;
  const startY: number = repeatsY
    ? top - Math.ceil(top / height) * height
    : top;
  let tiles: number = 0;
  for (
    let y: number = startY;
    y < box.height && tiles < MAX_TILES;
    y += height
  ) {
    for (
      let x: number = startX;
      x < box.width && tiles < MAX_TILES;
      x += width
    ) {
      context.drawImage(
        image,
        x * scale,
        y * scale,
        width * scale,
        height * scale,
      );
      tiles += 1;
      if (!repeatsX) break;
    }
    if (!repeatsY) break;
  }
};

const renderLayers = async (
  element: Element,
  layers: LayerStyle[],
  box: BoxRect,
): Promise<RenderedBackdrop | null> => {
  const scale: number = Math.min(
    1,
    MAX_CANVAS_SIDE_PX / Math.max(box.width, box.height),
  );
  const canvas: HTMLCanvasElement = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(box.width * scale));
  canvas.height = Math.max(1, Math.round(box.height * scale));
  const context: CanvasRenderingContext2D | null = canvas.getContext("2d");
  if (!context) return null;
  const base: RGBAColor = getEffectiveBackgroundColorOfElement(element);
  context.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let index: number = layers.length - 1; index >= 0; index--) {
    const layer: LayerStyle = layers[index];
    const url: RegExpMatchArray | null = layer.image.match(IMAGE_URL);
    const image: HTMLImageElement | null = await loadImage(
      url ? url[2] : gradientSource(layer, box.width, box.height),
    );
    if (!image) return null;
    if (url) {
      drawImageLayer(context, layer, image, box, scale);
    } else {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    }
  }
  try {
    return {
      data: context.getImageData(0, 0, canvas.width, canvas.height).data,
      width: canvas.width,
      height: canvas.height,
      scale,
    };
  } catch {
    return null;
  }
};

const requestRender = (
  element: Element,
  layers: LayerStyle[],
): RenderedBackdrop | null | undefined => {
  if (!canRender()) return null;
  const box: DOMRect = element.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const key: string = [
    ...layers.map((layer: LayerStyle): string =>
      [layer.image, layer.size, layer.position, layer.repeat].join("|"),
    ),
    Math.round(box.width),
    Math.round(box.height),
  ].join("|");
  const known: RenderEntry | undefined = renders.get(element);
  if (known && known.key === key) return known.value;
  const entry: RenderEntry = { key, value: undefined };
  renders.set(element, entry);
  const size: BoxRect = {
    left: box.left,
    top: box.top,
    right: box.right,
    bottom: box.bottom,
    width: box.width,
    height: box.height,
  };
  const job: Promise<void> = renderLayers(element, layers, size)
    .then((value: RenderedBackdrop | null): void => {
      entry.value = value;
      return void 0;
    })
    .catch((): void => {
      entry.value = null;
    })
    .finally((): void => {
      pendingRenders.delete(job);
    });
  pendingRenders.add(job);
  return undefined;
};

const OVERLAY_PSEUDO_ELEMENTS: ReadonlyArray<string> = ["::after", "::before"];
const OVERLAY_POSITIONS: ReadonlyArray<string> = ["absolute", "fixed"];
const EDGE_INSET = "0px" as const;

const isCoveringOverlay = (style: CSSStyleDeclaration): boolean =>
  style.content !== "" &&
  style.content !== "none" &&
  style.content !== "normal" &&
  style.display !== "none" &&
  style.visibility !== "hidden" &&
  OVERLAY_POSITIONS.includes(style.position) &&
  [style.top, style.right, style.bottom, style.left].every(
    (inset: string): boolean => inset === EDGE_INSET,
  ) &&
  Number.parseFloat(style.opacity || "1") === 1 &&
  !(Number.parseInt(style.zIndex, 10) < 0);

export const readOverlayLayers = (element: Element): LayerStyle[] => {
  const layers: LayerStyle[] = [];
  for (const pseudo of OVERLAY_PSEUDO_ELEMENTS) {
    const style: CSSStyleDeclaration = window.getComputedStyle(element, pseudo);
    if (!isCoveringOverlay(style)) continue;
    layers.push(...readLayers(style));
    const color: string = style.backgroundColor;
    if (parseCssColorString(color)[3] > 0) {
      layers.push({
        image: `linear-gradient(${color}, ${color})`,
        size: "auto",
        position: "0% 0%",
        repeat: "no-repeat",
      });
    }
  }
  return layers;
};

export const requestBackdropRender = (
  element: Element,
  style: CSSStyleDeclaration,
): RenderedBackdrop | null | undefined =>
  requestRender(element, [...readOverlayLayers(element), ...readLayers(style)]);

const OBJECT_FIT_SIZES: Readonly<Record<string, string>> = {
  cover: "cover",
  contain: "contain",
  none: "auto",
  "scale-down": "contain",
};

const layerFor = (source: string, style: CSSStyleDeclaration): LayerStyle => ({
  image: `url("${source}")`,
  size: OBJECT_FIT_SIZES[style.objectFit] ?? "100% 100%",
  position: style.objectPosition || "50% 50%",
  repeat: "no-repeat",
});

export const requestImageElementRender = (
  image: Element,
): RenderedBackdrop | null | undefined => {
  const source: string =
    (image as Partial<HTMLImageElement>).currentSrc ||
    image.getAttribute("src") ||
    "";
  if (!source) return null;
  return requestRender(image, [
    layerFor(source, window.getComputedStyle(image)),
  ]);
};

const HAVE_CURRENT_DATA = 2 as const;

const frameSize = (media: Element): [number, number] => {
  const video: Partial<HTMLVideoElement> = media as Partial<HTMLVideoElement>;
  const canvas: Partial<HTMLCanvasElement> =
    media as Partial<HTMLCanvasElement>;
  return media.tagName.toLowerCase() === "video"
    ? [video.videoWidth ?? 0, video.videoHeight ?? 0]
    : [canvas.width ?? 0, canvas.height ?? 0];
};

const fitFrame = (
  fit: string,
  box: DOMRect,
  width: number,
  height: number,
): [number, number] => {
  if (fit === "fill") return [box.width, box.height];
  if (fit === "none") return [width, height];
  const ratios: [number, number] = [box.width / width, box.height / height];
  const ratio: number =
    fit === "cover" ? Math.max(...ratios) : Math.min(...ratios);
  return [width * ratio, height * ratio];
};

const drawFrame = (
  media: Element,
  isVideo: boolean,
): RenderedBackdrop | null => {
  const box: DOMRect = media.getBoundingClientRect();
  const [width, height]: [number, number] = frameSize(media);
  if (box.width <= 0 || box.height <= 0 || width <= 0 || height <= 0) {
    return null;
  }
  const scale: number = Math.min(
    1,
    MAX_CANVAS_SIDE_PX / Math.max(box.width, box.height),
  );
  const canvas: HTMLCanvasElement = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(box.width * scale));
  canvas.height = Math.max(1, Math.round(box.height * scale));
  const context: CanvasRenderingContext2D | null = canvas.getContext("2d");
  if (!context) return null;
  const base: RGBAColor = getEffectiveBackgroundColorOfElement(media);
  context.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const fit: string = isVideo
    ? window.getComputedStyle(media).objectFit || "contain"
    : "fill";
  const [drawnWidth, drawnHeight]: [number, number] = fitFrame(
    fit,
    box,
    width,
    height,
  );
  try {
    context.drawImage(
      media as CanvasImageSource,
      ((box.width - drawnWidth) / 2) * scale,
      ((box.height - drawnHeight) / 2) * scale,
      drawnWidth * scale,
      drawnHeight * scale,
    );
    return {
      data: context.getImageData(0, 0, canvas.width, canvas.height).data,
      width: canvas.width,
      height: canvas.height,
      scale,
    };
  } catch {
    return null;
  }
};

export const readMediaFrame = (
  media: Element,
): RenderedBackdrop | null | undefined => {
  if (!canRender()) return null;
  const isVideo: boolean = media.tagName.toLowerCase() === "video";
  const video: Partial<HTMLVideoElement> = media as Partial<HTMLVideoElement>;
  if (!isVideo || (video.readyState ?? 0) >= HAVE_CURRENT_DATA) {
    return drawFrame(media, isVideo);
  }
  const poster: string = video.poster ?? "";
  return poster
    ? requestRender(media, [layerFor(poster, window.getComputedStyle(media))])
    : null;
};

export const waitForBackdropRenders = async (
  timeoutMs: number,
): Promise<boolean> => {
  if (pendingRenders.size === 0) return false;
  await Promise.race([
    Promise.all([...pendingRenders]),
    new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, timeoutMs);
    }),
  ]);
  return true;
};

const luminanceOf = (color: RGBAColor): number =>
  0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];

export const sampleRegion = (
  rendered: RenderedBackdrop,
  box: BoxRect,
  region: BoxRect,
): RGBAColor[] | null => {
  const left: number = Math.max(region.left, box.left) - box.left;
  const top: number = Math.max(region.top, box.top) - box.top;
  const right: number = Math.min(region.right, box.right) - box.left;
  const bottom: number = Math.min(region.bottom, box.bottom) - box.top;
  if (right <= left || bottom <= top) return null;
  const stepX: number = (right - left) / MAX_SAMPLES_PER_AXIS;
  const stepY: number = (bottom - top) / MAX_SAMPLES_PER_AXIS;
  let darkest: RGBAColor | null = null;
  let lightest: RGBAColor | null = null;
  for (let row: number = 0; row < MAX_SAMPLES_PER_AXIS; row++) {
    for (let column: number = 0; column < MAX_SAMPLES_PER_AXIS; column++) {
      const x: number = Math.min(
        rendered.width - 1,
        Math.floor((left + (column + 0.5) * stepX) * rendered.scale),
      );
      const y: number = Math.min(
        rendered.height - 1,
        Math.floor((top + (row + 0.5) * stepY) * rendered.scale),
      );
      const offset: number = (y * rendered.width + x) * 4;
      const pixel: RGBAColor = [
        rendered.data[offset],
        rendered.data[offset + 1],
        rendered.data[offset + 2],
        1,
      ];
      if (!darkest || luminanceOf(pixel) < luminanceOf(darkest))
        darkest = pixel;
      if (!lightest || luminanceOf(pixel) > luminanceOf(lightest)) {
        lightest = pixel;
      }
    }
  }
  return darkest && lightest ? [darkest, lightest] : null;
};

export const sampleRegions = (
  rendered: RenderedBackdrop,
  box: BoxRect,
  regions: BoxRect[],
): RGBAColor[] | null => {
  let darkest: RGBAColor | null = null;
  let lightest: RGBAColor | null = null;
  for (const region of regions) {
    const sampled: RGBAColor[] | null = sampleRegion(rendered, box, region);
    if (!sampled) continue;
    if (!darkest || luminanceOf(sampled[0]) < luminanceOf(darkest)) {
      darkest = sampled[0];
    }
    if (!lightest || luminanceOf(sampled[1]) > luminanceOf(lightest)) {
      lightest = sampled[1];
    }
  }
  return darkest && lightest ? [darkest, lightest] : null;
};
