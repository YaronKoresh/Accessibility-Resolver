import { cleanText } from "./accname";
import { describeElementTag, type Finding, tagOf } from "./findings";
import { getComposedParent, getPointerTarget } from "./visibility";

const INTERACTIVE_ROLES: ReadonlySet<string> = new Set<string>([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "combobox",
  "slider",
  "spinbutton",
  "textbox",
  "searchbox",
  "treeitem",
]);

const NATIVE_FOCUSABLE_SELECTOR =
  "a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable='true'], [contenteditable='']" as const;

const OPERABLE_SELECTOR: string = `${NATIVE_FOCUSABLE_SELECTOR}, [tabindex]`;

const POINTER_EXEMPT_SELECTOR =
  "label, summary, option, optgroup, details, html, body" as const;

const CLICK_EVENTS: ReadonlySet<string> = new Set<string>([
  "click",
  "mousedown",
  "mouseup",
  "pointerdown",
  "pointerup",
  "touchstart",
  "touchend",
]);

export type ClickSignal =
  | "onclick"
  | "role"
  | "listener"
  | "jquery"
  | "delegated"
  | "framework"
  | "attribute"
  | "cursor"
  | null;

let clickListeners: WeakSet<EventTarget> = new WeakSet<EventTarget>();
let originalAddEventListener:
  typeof EventTarget.prototype.addEventListener | null = null;

const eventTargetClass = (): typeof EventTarget | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window as unknown as { EventTarget?: typeof EventTarget }).EventTarget;

export const trackClickListeners = (): void => {
  const target: typeof EventTarget | undefined = eventTargetClass();
  if (originalAddEventListener || !target) return;
  const original: typeof EventTarget.prototype.addEventListener =
    target.prototype.addEventListener;
  originalAddEventListener = original;
  target.prototype.addEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (listener && CLICK_EVENTS.has(type)) {
      clickListeners.add((this as EventTarget | undefined) ?? window);
    }
    original.call(this, type, listener, options);
  };
};

export const stopTrackingClickListeners = (): void => {
  delegatedReadAt = -Infinity;
  const target: typeof EventTarget | undefined = eventTargetClass();
  if (!originalAddEventListener || !target) return;
  target.prototype.addEventListener = originalAddEventListener;
  originalAddEventListener = null;
  clickListeners = new WeakSet<EventTarget>();
};

interface JQueryHandler {
  selector?: string;
}

interface JQueryLike {
  _data?: (
    element: Node,
    key: string,
  ) => Record<string, JQueryHandler[] | undefined> | undefined;
}

interface DelegatedClick {
  host: Node;

  selector: string;
}

const DELEGATION_CACHE_MS = 1000 as const;
const HANDLER_ATTRIBUTES: ReadonlyArray<string> = [
  "ng-click",
  "data-ng-click",
  "@click",
  "v-on:click",
  "x-on:click",
  "wire:click",
  "hx-get",
  "hx-post",
  "hx-put",
  "hx-delete",
  "hx-patch",
  "data-toggle",
  "data-bs-toggle",
  "data-dismiss",
  "data-bs-dismiss",
  "data-fancybox",
];
const STIMULUS_CLICK: RegExp = /(^|\s)(click->|[\w-]+#)/;

let delegatedClicks: DelegatedClick[] = [];
let delegatedReadAt: number = -Infinity;

const getJQuery = (): JQueryLike | undefined =>
  (window as unknown as { jQuery?: JQueryLike }).jQuery;

const readJQueryClicks = (jquery: JQueryLike, node: Node): JQueryHandler[] => {
  try {
    const events: Record<string, JQueryHandler[] | undefined> | undefined =
      jquery._data?.(node, "events");
    if (!events) return [];
    return Object.keys(events)
      .filter((type: string): boolean => CLICK_EVENTS.has(type))
      .flatMap((type: string): JQueryHandler[] => events[type] ?? []);
  } catch {
    return [];
  }
};

const hasJQueryClick = (element: Element): boolean => {
  const jquery: JQueryLike | undefined = getJQuery();
  if (typeof jquery?._data !== "function") return false;
  return readJQueryClicks(jquery, element).some(
    (handler: JQueryHandler): boolean => !handler.selector,
  );
};

const readDelegatedClicks = (owner: Document): DelegatedClick[] => {
  const jquery: JQueryLike | undefined = getJQuery();
  if (typeof jquery?._data !== "function") return [];
  const hosts: Node[] = [owner, ...Array.from(owner.querySelectorAll("*"))];
  return hosts.flatMap((host: Node): DelegatedClick[] =>
    readJQueryClicks(jquery, host).flatMap(
      (handler: JQueryHandler): DelegatedClick[] =>
        handler.selector ? [{ host, selector: handler.selector }] : [],
    ),
  );
};

const matchesSafely = (element: Element, selector: string): boolean => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};

const hasDelegatedClick = (element: Element): boolean => {
  const time: number = Date.now();
  if (time - delegatedReadAt > DELEGATION_CACHE_MS) {
    delegatedClicks = readDelegatedClicks(element.ownerDocument);
    delegatedReadAt = time;
  }
  return delegatedClicks.some(
    (entry: DelegatedClick): boolean =>
      entry.host.contains(element) && matchesSafely(element, entry.selector),
  );
};

const hasHandlerAttribute = (element: Element): boolean =>
  HANDLER_ATTRIBUTES.some((name: string): boolean =>
    element.hasAttribute(name),
  ) || STIMULUS_CLICK.test(element.getAttribute("data-action") ?? "");

const hasFrameworkClick = (element: Element): boolean => {
  const propsKey: string | undefined = Object.keys(element).find(
    (key: string): boolean =>
      key.startsWith("__reactProps$") ||
      key.startsWith("__reactEventHandlers$"),
  );
  if (propsKey) {
    const props: Record<string, unknown> | undefined = (
      element as unknown as Record<string, Record<string, unknown> | undefined>
    )[propsKey];
    if (typeof props?.onClick === "function") return true;
  }
  if (
    typeof (element as unknown as { $$click?: unknown }).$$click === "function"
  )
    return true;
  const vueInvokers: Record<string, unknown> | undefined = (
    element as unknown as { _vei?: Record<string, unknown> }
  )._vei;
  return vueInvokers !== undefined && "onClick" in vueInvokers;
};

const isReactEventRoot = (element: Element): boolean =>
  Object.keys(element).some(
    (key: string): boolean =>
      key.startsWith("_reactListening") ||
      key.startsWith("__reactContainer$") ||
      key === "_reactRootContainer",
  );

const startsPointerCursor = (element: Element): boolean => {
  if (window.getComputedStyle(element).cursor !== "pointer") return false;
  const parent: Element | null = getComposedParent(element);
  return !parent || window.getComputedStyle(parent).cursor !== "pointer";
};

const EMPTY_HANDLER: RegExp =
  /^(?:function(?:\s+[\w$]+)?\s*\(\s*\)|\(\s*\)\s*=>)\s*\{\s*\}$/;

const hasOnclickHandler = (element: Element): boolean => {
  const handler: unknown = (element as Partial<HTMLElement>).onclick;
  return (
    typeof handler === "function" && !EMPTY_HANDLER.test(String(handler).trim())
  );
};

export const getClickSignal = (element: Element): ClickSignal => {
  if (element.hasAttribute("onclick") || hasOnclickHandler(element)) {
    return "onclick";
  }
  const role: string = cleanText(element.getAttribute("role")).toLowerCase();
  if (INTERACTIVE_ROLES.has(role)) return "role";
  if (clickListeners.has(element) && !isReactEventRoot(element)) {
    return "listener";
  }
  if (hasJQueryClick(element)) return "jquery";
  if (hasDelegatedClick(element)) return "delegated";
  if (hasFrameworkClick(element)) return "framework";
  if (hasHandlerAttribute(element)) return "attribute";
  return startsPointerCursor(element) ? "cursor" : null;
};

const holdsOperable = (element: Element): boolean =>
  element.matches(OPERABLE_SELECTOR) ||
  element.querySelector(OPERABLE_SELECTOR) !== null;

const hasOperableInFlatTree = (element: Element): boolean => {
  if (element.shadowRoot?.querySelector(OPERABLE_SELECTOR)) return true;
  const slot: Partial<HTMLSlotElement> = element as Partial<HTMLSlotElement>;
  if (typeof slot.assignedNodes !== "function") return false;
  return slot
    .assignedNodes({ flatten: true })
    .some(
      (node: Node): boolean =>
        node.nodeType === 1 && holdsOperable(node as Element),
    );
};

const isKeyboardOperable = (element: Element): boolean =>
  element.hasAttribute("tabindex") ||
  element.matches(NATIVE_FOCUSABLE_SELECTOR) ||
  element.closest(OPERABLE_SELECTOR) !== null ||
  element.querySelector(OPERABLE_SELECTOR) !== null ||
  hasOperableInFlatTree(element);

const SIGNAL_REASONS: Readonly<Record<Exclude<ClickSignal, null>, string>> = {
  onclick: "has an onclick handler",
  role: "has an interactive role",
  listener: "has a click listener",
  jquery: "has a jQuery click handler",
  delegated: "matches a delegated jQuery click handler",
  framework: "has a framework click handler",
  attribute: "has a click behaviour attribute",
  cursor: "shows a pointer cursor",
};

const hasNoBoxToClick = (element: Element): boolean => {
  const page: DOMRect =
    element.ownerDocument.documentElement.getBoundingClientRect();
  return (
    page.width > 0 &&
    page.height > 0 &&
    getPointerTarget(element).state === "empty"
  );
};

const CONTENT_SELECTOR =
  "img, svg, canvas, video, audio, picture, object, embed, iframe, input, select, textarea, button, [aria-label], [aria-labelledby], [title], [role]" as const;

const paintsContent = (element: Element): boolean => {
  if (window.getComputedStyle(element).backgroundImage.includes("url(")) {
    return true;
  }
  return ["::before", "::after"].some((pseudo: string): boolean => {
    const content: string = window.getComputedStyle(element, pseudo).content;
    return (
      content !== "" &&
      content !== "none" &&
      content !== "normal" &&
      content !== '""'
    );
  });
};

const isBareSurface = (element: Element): boolean => {
  if (cleanText(element.textContent) !== "") return false;
  if (element.matches(CONTENT_SELECTOR)) return false;
  if (element.querySelector(CONTENT_SELECTOR)) return false;
  if (paintsContent(element)) return false;
  return !Array.from(element.querySelectorAll("*")).some(paintsContent);
};

export const keyboardFindings = (element: Element): Finding[] => {
  if (element.matches(POINTER_EXEMPT_SELECTOR)) return [];
  if (element.getAttribute("aria-disabled") === "true") return [];
  if (isKeyboardOperable(element)) return [];
  const signal: ClickSignal = getClickSignal(element);
  if (!signal) return [];
  if (hasNoBoxToClick(element) || isBareSurface(element)) return [];
  const isCertain: boolean = signal !== "cursor";
  return [
    {
      element,
      guideline: "2.1.1",
      criterion: "Keyboard",
      severity: isCertain ? "Critical" : "Moderate",
      message: isCertain
        ? `Clickable ${describeElementTag(element)} cannot be reached with the keyboard (it ${SIGNAL_REASONS[signal]})`
        : `${describeElementTag(element)} looks clickable (it ${SIGNAL_REASONS[signal]}) but cannot be reached with the keyboard`,
      recommendation:
        'Use a <button> or <a href>, or add tabindex="0" and handle the Enter and Space keys.',
    },
  ];
};

export { tagOf };
