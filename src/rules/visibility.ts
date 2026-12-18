export interface BoxRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type PointerTargetState = "visible" | "empty" | "clipped";

export interface PointerTarget {
  state: PointerTargetState;
  rect: BoxRect;
  isViewportFixed: boolean;
}

export interface ClippedBox {
  rect: BoxRect;
  isViewportFixed: boolean;
}

const CLIPPING_OVERFLOWS: ReadonlySet<string> = new Set<string>([
  "hidden",
  "clip",
]);

const toBoxRect = (
  left: number,
  top: number,
  right: number,
  bottom: number,
): BoxRect => ({
  left,
  top,
  right,
  bottom,
  width: Math.max(0, right - left),
  height: Math.max(0, bottom - top),
});

const hasArea = (rect: BoxRect): boolean => rect.width > 0 && rect.height > 0;

export const getComposedParent = (element: Element): Element | null => {
  const slot: Element | null | undefined = (element as Partial<Element>)
    .assignedSlot;
  if (slot) return slot;
  if (element.parentElement) return element.parentElement;
  const rootNode: Node = element.getRootNode();
  return typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot
    ? rootNode.host
    : null;
};

const skipsContent = (parent: Element, child: Element): boolean => {
  if (
    parent.tagName.toLowerCase() === "details" &&
    !parent.hasAttribute("open")
  ) {
    const summary: Element | undefined = Array.from(parent.children).find(
      (candidate: Element): boolean =>
        candidate.tagName.toLowerCase() === "summary",
    );
    return summary !== child;
  }
  return (
    window.getComputedStyle(parent).getPropertyValue("content-visibility") ===
    "hidden"
  );
};

export const computeElementRendered = (element: Element): boolean => {
  const ownStyle: CSSStyleDeclaration = window.getComputedStyle(element);
  if (ownStyle.visibility === "hidden" || ownStyle.visibility === "collapse") {
    return false;
  }

  let node: Element | null = element;
  while (node) {
    if (window.getComputedStyle(node).display === "none") {
      return false;
    }
    if (node.parentElement?.shadowRoot && !node.assignedSlot) return false;
    const parent: Element | null = getComposedParent(node);
    if (parent && skipsContent(parent, node)) return false;
    node = parent;
  }

  return true;
};

export const getPointerRect = (element: Element): BoxRect => {
  const own: DOMRect = element.getBoundingClientRect();
  if (hasArea(own)) return own;

  let left: number = Infinity;
  let top: number = Infinity;
  let right: number = -Infinity;
  let bottom: number = -Infinity;
  for (const descendant of Array.from(element.querySelectorAll("*"))) {
    const rect: DOMRect = descendant.getBoundingClientRect();
    if (!hasArea(rect)) continue;
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  }
  return left === Infinity ? own : toBoxRect(left, top, right, bottom);
};

export const clipToOverflowAncestors = (
  element: Element,
  rect: BoxRect,
): ClippedBox => {
  let left: number = rect.left;
  let top: number = rect.top;
  let right: number = rect.right;
  let bottom: number = rect.bottom;
  let position: string = window.getComputedStyle(element).position;
  let ancestor: Element | null = getComposedParent(element);

  while (ancestor && position !== "fixed") {
    const style: CSSStyleDeclaration = window.getComputedStyle(ancestor);
    const isContainingBlock: boolean =
      position !== "absolute" || style.position !== "static";
    if (isContainingBlock) {
      const clipsX: boolean = CLIPPING_OVERFLOWS.has(style.overflowX);
      const clipsY: boolean = CLIPPING_OVERFLOWS.has(style.overflowY);
      if (clipsX || clipsY) {
        const box: DOMRect = ancestor.getBoundingClientRect();
        if (clipsX) {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (clipsY) {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
      }
      position = style.position;
    }
    ancestor = getComposedParent(ancestor);
  }

  return {
    rect: toBoxRect(left, top, right, bottom),
    isViewportFixed: position === "fixed",
  };
};

export const getPointerTarget = (element: Element): PointerTarget => {
  const rect: BoxRect = getPointerRect(element);
  if (!hasArea(rect)) return { state: "empty", rect, isViewportFixed: false };
  const clipped: ClippedBox = clipToOverflowAncestors(element, rect);
  return {
    state: hasArea(clipped.rect) ? "visible" : "clipped",
    rect,
    isViewportFixed: clipped.isViewportFixed,
  };
};

export const isKeyboardFocusable = (element: Element): boolean => {
  const tabindex: string | null = element.getAttribute("tabindex");
  if (tabindex !== null && parseInt(tabindex, 10) < 0) return false;
  if ((element as Partial<HTMLButtonElement>).disabled === true) return false;
  return element.closest("[inert]") === null;
};

export const isHiddenFromAssistiveTechnology = (element: Element): boolean => {
  let node: Element | null = element;
  while (node) {
    if (node.getAttribute("aria-hidden") === "true") return true;
    node = getComposedParent(node);
  }
  return !computeElementRendered(element);
};
