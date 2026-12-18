import {
  blendColors,
  getEffectiveBackgroundColorOfElement,
  parseCssColorString,
  type RGBAColor,
} from "../utils";

import {
  readMediaFrame,
  type RenderedBackdrop,
  requestBackdropRender,
  requestImageElementRender,
  sampleRegions,
  waitForBackdropRenders,
} from "./backdrop-render";
import { type BoxRect, getComposedParent } from "./visibility";

export interface Backdrop {
  colors: RGBAColor[];

  hasImage: boolean;

  isImageMeasured: boolean;

  isExact: boolean;

  source: Element | null;
}

const OPAQUE_ALPHA = 1 as const;
const GRADIENT_COLOR: RegExp = /rgba?\([^()]*\)|#[0-9a-f]{3,8}\b/gi;

export const waitForBackdropImages: (timeoutMs: number) => Promise<boolean> =
  waitForBackdropRenders;

const TEXT_NODE = 3 as const;
const MAX_TEXT_LINES = 8 as const;

const readTextRegions = (subject: Element): BoxRect[] | null => {
  const owner: Document = subject.ownerDocument;
  if (typeof owner.createRange !== "function") return null;
  const lines: BoxRect[] = [];
  for (const node of Array.from(subject.childNodes)) {
    if (node.nodeType !== TEXT_NODE || !(node.textContent ?? "").trim()) {
      continue;
    }
    const range: Range = owner.createRange();
    range.selectNodeContents(node);
    if (typeof range.getClientRects !== "function") return null;
    for (const line of Array.from(range.getClientRects())) {
      if (line.width > 0 && line.height > 0) lines.push(line);
    }
  }
  return lines.length > 0 && lines.length <= MAX_TEXT_LINES ? lines : null;
};

const regionsOf = (subject: Element, isTextOnly: boolean): BoxRect[] =>
  (isTextOnly ? readTextRegions(subject) : null) ?? [
    subject.getBoundingClientRect(),
  ];

const overlay = (colors: RGBAColor[], base: RGBAColor): RGBAColor[] =>
  colors.map((color: RGBAColor): RGBAColor => blendColors(color, base));

const readImageLayer = (
  element: Element,
  style: CSSStyleDeclaration,
  subject: Element,
  isTextOnly: boolean,
): Backdrop => {
  const base: RGBAColor = getEffectiveBackgroundColorOfElement(element);
  const rendered: RenderedBackdrop | null | undefined = requestBackdropRender(
    element,
    style,
  );
  const sampled: RGBAColor[] | null = rendered
    ? sampleRegions(
        rendered,
        element.getBoundingClientRect(),
        regionsOf(subject, isTextOnly),
      )
    : null;
  if (sampled) {
    return {
      colors: sampled,
      hasImage: true,
      isImageMeasured: true,
      isExact: true,
      source: element,
    };
  }
  const stops: RGBAColor[] = /url\(/i.test(style.backgroundImage)
    ? []
    : (style.backgroundImage.match(GRADIENT_COLOR) ?? []).map(
        (color: string): RGBAColor => parseCssColorString(color),
      );
  return {
    colors: stops.length > 0 ? overlay(stops, base) : [base],
    hasImage: true,
    isImageMeasured: stops.length > 0,
    isExact: false,
    source: element,
  };
};

const DOCUMENT_POSITION_PRECEDING = 2 as const;
const MEDIA_SELECTOR = "img, video, canvas" as const;

interface BehindLayer {
  element: Element;

  overlays: RGBAColor[];
}

const covers = (outer: DOMRect, inner: DOMRect): boolean => {
  const x: number = inner.left + inner.width / 2;
  const y: number = inner.top + inner.height / 2;
  return (
    outer.width > 0 &&
    outer.height > 0 &&
    x >= outer.left &&
    x <= outer.right &&
    y >= outer.top &&
    y <= outer.bottom
  );
};

const readStack = (subject: Element, rect: DOMRect): Element[] | null => {
  const owner: Document = subject.ownerDocument;
  const view: Window | null = owner.defaultView;
  const x: number = rect.left + rect.width / 2;
  const y: number = rect.top + rect.height / 2;
  const isOnScreen: boolean =
    view !== null &&
    x >= 0 &&
    y >= 0 &&
    x <= view.innerWidth &&
    y <= view.innerHeight;
  if (!isOnScreen || typeof owner.elementsFromPoint !== "function") {
    return null;
  }
  const stack: Element[] = owner.elementsFromPoint(x, y);
  const subjectIndex: number = stack.findIndex(
    (entry: Element): boolean => entry === subject || subject.contains(entry),
  );
  return subjectIndex === -1 ? null : stack.slice(subjectIndex + 1);
};

const findInStack = (
  subject: Element,
  below: Element[],
): BehindLayer | null => {
  const overlays: RGBAColor[] = [];
  for (const entry of below) {
    if (subject.contains(entry) || entry.contains(subject)) continue;
    const style: CSSStyleDeclaration = window.getComputedStyle(entry);
    const opacity: number = Number.parseFloat(style.opacity || "1");
    if (opacity === 0) continue;
    const color: RGBAColor = parseCssColorString(style.backgroundColor);
    const alpha: number = color[3] * opacity;
    const hasPicture: boolean =
      entry.matches(MEDIA_SELECTOR) ||
      (style.backgroundImage !== "" && style.backgroundImage !== "none");
    if (hasPicture || alpha >= OPAQUE_ALPHA) {
      return { element: entry, overlays };
    }
    if (alpha > 0) overlays.push([color[0], color[1], color[2], alpha]);
  }
  return null;
};

const findPrecedingImage = (
  subject: Element,
  rect: DOMRect,
  isHitTested: boolean,
): BehindLayer | null => {
  const scope: Document | ShadowRoot = subject.getRootNode() as
    Document | ShadowRoot;
  if (typeof scope.querySelectorAll !== "function") return null;
  for (const image of Array.from(scope.querySelectorAll(MEDIA_SELECTOR))) {
    if (subject.contains(image) || image.contains(subject)) continue;
    if (
      (subject.compareDocumentPosition(image) & DOCUMENT_POSITION_PRECEDING) ===
      0
    ) {
      continue;
    }
    if (!covers(image.getBoundingClientRect(), rect)) continue;
    const style: CSSStyleDeclaration = window.getComputedStyle(image);
    if (style.display === "none") continue;
    if (isHitTested && style.pointerEvents !== "none") continue;
    return { element: image, overlays: [] };
  }
  return null;
};

const findLayerBehind = (subject: Element): BehindLayer | null => {
  const rect: DOMRect = subject.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const below: Element[] | null = readStack(subject, rect);
  return (
    (below ? findInStack(subject, below) : null) ??
    findPrecedingImage(subject, rect, below !== null)
  );
};

const readMediaElement = (
  media: Element,
  subject: Element,
  isTextOnly: boolean,
): Backdrop => {
  const rendered: RenderedBackdrop | null | undefined =
    media.tagName.toLowerCase() === "img"
      ? requestImageElementRender(media)
      : readMediaFrame(media);
  const sampled: RGBAColor[] | null = rendered
    ? sampleRegions(
        rendered,
        media.getBoundingClientRect(),
        regionsOf(subject, isTextOnly),
      )
    : null;
  return {
    colors: sampled ?? [getEffectiveBackgroundColorOfElement(media)],
    hasImage: true,
    isImageMeasured: sampled !== null,
    isExact: sampled !== null,
    source: media,
  };
};

const readLayerBehind = (
  layer: Element,
  subject: Element,
  isTextOnly: boolean,
): Backdrop => {
  if (layer.matches(MEDIA_SELECTOR)) {
    return readMediaElement(layer, subject, isTextOnly);
  }
  const style: CSSStyleDeclaration = window.getComputedStyle(layer);
  if (style.backgroundImage && style.backgroundImage !== "none") {
    return readImageLayer(layer, style, subject, isTextOnly);
  }
  return {
    colors: [parseCssColorString(style.backgroundColor)],
    hasImage: false,
    isImageMeasured: false,
    isExact: true,
    source: layer,
  };
};

export const getBackdrop = (
  element: Element,
  subject: Element = element,
  isTextOnly: boolean = false,
): Backdrop => {
  const layers: RGBAColor[] = [];
  let backdrop: Backdrop | null = null;
  const behind: BehindLayer | null = findLayerBehind(subject);
  let current: Element | null = element;
  while (current && !backdrop) {
    if (behind && current.contains(behind.element)) {
      backdrop = readLayerBehind(behind.element, subject, isTextOnly);
      layers.push(...behind.overlays);
      break;
    }
    const style: CSSStyleDeclaration = window.getComputedStyle(current);
    const backgroundImage: string = style.backgroundImage;
    if (backgroundImage && backgroundImage !== "none") {
      backdrop = readImageLayer(current, style, subject, isTextOnly);
      break;
    }
    const color: RGBAColor = parseCssColorString(style.backgroundColor);
    if (color[3] >= OPAQUE_ALPHA) {
      backdrop = {
        colors: [color],
        hasImage: false,
        isImageMeasured: false,
        isExact: true,
        source: current,
      };
      break;
    }
    if (color[3] > 0) layers.push(color);
    current = getComposedParent(current);
  }
  const resolved: Backdrop = backdrop ?? {
    colors: [[255, 255, 255, 1]],
    hasImage: false,
    isImageMeasured: false,
    isExact: true,
    source: null,
  };
  return {
    ...resolved,
    colors: resolved.colors.map((color: RGBAColor): RGBAColor => {
      let result: RGBAColor = color;
      for (let index: number = layers.length - 1; index >= 0; index--) {
        result = blendColors(layers[index], result);
      }
      return result;
    }),
  };
};
