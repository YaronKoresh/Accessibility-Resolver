const NAME_DEPTH_LIMIT = 12 as const;
const TEXT_NODE = 3 as const;
const ELEMENT_NODE = 1 as const;

const NO_NAME_FROM_CONTENT_ROLES: ReadonlySet<string> = new Set<string>([
  "combobox",
  "listbox",
  "slider",
  "spinbutton",
  "textbox",
  "searchbox",
  "scrollbar",
  "progressbar",
  "img",
]);

const SELF_NAMING_INPUT_TYPES: ReadonlySet<string> = new Set<string>([
  "submit",
  "reset",
]);

const VALUE_NAMED_INPUT_TYPES: ReadonlySet<string> = new Set<string>([
  "button",
  "submit",
  "reset",
]);

export type NameSource =
  | "aria-labelledby"
  | "aria-label"
  | "label"
  | "content"
  | "value"
  | "alt"
  | "title"
  | "placeholder"
  | "none";

export interface AccessibleName {
  name: string;

  source: NameSource;
}

export const cleanText = (text: string | null | undefined): string =>
  (text ?? "").replace(/\s+/g, " ").trim();

const roleOf = (element: Element): string =>
  cleanText(element.getAttribute("role")).toLowerCase().split(" ")[0] ?? "";

const isSkippedInName = (element: Element): boolean => {
  if (element.getAttribute("aria-hidden") === "true") return true;
  const style: CSSStyleDeclaration = window.getComputedStyle(element);
  return style.display === "none" || style.visibility === "hidden";
};

export const readPseudoStyle = (
  element: Element,
  pseudo: string,
): CSSStyleDeclaration | null => {
  try {
    return window.getComputedStyle(element, pseudo);
  } catch {
    return null;
  }
};

const generatedText = (element: Element, pseudo: string): string => {
  const content: string = readPseudoStyle(element, pseudo)?.content ?? "";
  if (!content || content === "none" || content === "normal") return "";
  const alternative: RegExpMatchArray | null = content.match(
    /\/\s*(["'])(.*?)\1\s*$/,
  );
  if (alternative) return alternative[2];
  return Array.from(content.matchAll(/(["'])((?:\\.|(?!\1).)*)\1/g))
    .map((match: RegExpMatchArray): string => match[2])
    .join("")
    .replace(/[\uE000-\uF8FF]/g, "");
};

const svgTitle = (element: Element): string => {
  const title: Element | undefined = Array.from(element.children).find(
    (child: Element): boolean => child.tagName.toLowerCase() === "title",
  );
  return cleanText(title?.textContent);
};

const embeddedControlValue = (element: Element): string | null => {
  const tagName: string = element.tagName.toLowerCase();
  const role: string = roleOf(element);
  if (tagName === "select") {
    const selected: HTMLOptionElement | undefined = Array.from(
      (element as HTMLSelectElement).selectedOptions ?? [],
    )[0];
    return cleanText(selected?.textContent);
  }
  if (tagName === "textarea" || role === "textbox") {
    return cleanText(
      (element as Partial<HTMLTextAreaElement>).value ?? element.textContent,
    );
  }
  if (tagName === "input") {
    const type: string = cleanText(element.getAttribute("type")).toLowerCase();
    if (["checkbox", "radio", "hidden", "file", "password"].includes(type)) {
      return "";
    }
    return cleanText((element as HTMLInputElement).value);
  }
  if (role === "slider" || role === "spinbutton") {
    return cleanText(
      element.getAttribute("aria-valuetext") ??
        element.getAttribute("aria-valuenow"),
    );
  }
  return null;
};

const ownedElements = (element: Element): Element[] => {
  const scope: Document | ShadowRoot = element.getRootNode() as
    Document | ShadowRoot;
  if (typeof scope.getElementById !== "function") return [];
  return cleanText(element.getAttribute("aria-owns"))
    .split(" ")
    .filter(Boolean)
    .map((id: string): Element | null => scope.getElementById(id))
    .filter((owned: Element | null): owned is Element => owned !== null);
};

const contentText = (
  element: Element,
  depth: number,
  subject: Element,
): string => {
  const parts: string[] = [generatedText(element, "::before")];
  const slotted: Node[] =
    element.tagName.toLowerCase() === "slot"
      ? ((element as HTMLSlotElement).assignedNodes?.({ flatten: true }) ?? [])
      : [];
  const children: Node[] = [
    ...(slotted.length > 0
      ? slotted
      : Array.from((element.shadowRoot ?? element).childNodes)),
    ...ownedElements(element),
  ];
  for (const node of children) {
    if (node.nodeType === TEXT_NODE) {
      parts.push(node.textContent ?? "");
    } else if (node.nodeType === ELEMENT_NODE) {
      parts.push(textAlternative(node as Element, depth + 1, false, subject));
    }
  }
  parts.push(generatedText(element, "::after"));
  return cleanText(parts.join(" "));
};

const referencedText = (element: Element, subject: Element): string => {
  const scope: Document | ShadowRoot = element.getRootNode() as
    Document | ShadowRoot;
  if (typeof scope.getElementById !== "function") return "";
  return cleanText(
    cleanText(element.getAttribute("aria-labelledby"))
      .split(" ")
      .filter(Boolean)
      .map((id: string): string => {
        const target: Element | null = scope.getElementById(id);
        if (!target) return "";
        return target === element
          ? ownText(target, 0, subject)
          : textAlternative(target, 0, true, subject, false);
      })
      .join(" "),
  );
};

const ownText = (element: Element, depth: number, subject: Element): string => {
  const label: string = cleanText(element.getAttribute("aria-label"));
  if (label) return label;
  const tagName: string = element.tagName.toLowerCase();
  if (tagName === "img" || tagName === "area") {
    return (
      cleanText(element.getAttribute("alt")) ||
      cleanText(element.getAttribute("title"))
    );
  }
  if (tagName === "svg") {
    return svgTitle(element) || cleanText(element.getAttribute("title"));
  }
  if (element !== subject) {
    const embedded: string | null = embeddedControlValue(element);
    if (embedded !== null) return embedded;
  }
  return (
    contentText(element, depth, subject) ||
    cleanText(element.getAttribute("title"))
  );
};

const textAlternative = (
  element: Element,
  depth: number,
  isReferenced: boolean,
  subject: Element,
  followsLabelledBy: boolean = true,
): string => {
  if (depth > NAME_DEPTH_LIMIT) return "";
  if (!isReferenced && isSkippedInName(element)) return "";
  if (followsLabelledBy && element !== subject) {
    const referenced: string = referencedText(element, subject);
    if (referenced) return referenced;
  }
  return ownText(element, depth, subject);
};

const labelText = (element: Element): string => {
  const labels: Element[] = Array.from(
    (element as Partial<HTMLInputElement>).labels ?? [],
  );
  if (labels.length === 0) {
    const scope: Document | ShadowRoot = element.getRootNode() as
      Document | ShadowRoot;
    if (element.id && typeof scope.querySelectorAll === "function") {
      for (const label of Array.from(scope.querySelectorAll("label"))) {
        if (label.getAttribute("for") === element.id) labels.push(label);
      }
    }
    const wrapping: Element | null = element.closest("label");
    if (wrapping && !labels.includes(wrapping)) labels.push(wrapping);
  }
  return cleanText(
    labels
      .map((label: Element): string => textAlternative(label, 0, true, element))
      .join(" "),
  );
};

const fieldName = (element: Element): AccessibleName => {
  const tagName: string = element.tagName.toLowerCase();
  const type: string = cleanText(element.getAttribute("type")).toLowerCase();
  const label: string = labelText(element);
  if (label) return { name: label, source: "label" };
  if (tagName === "input" && type === "image") {
    const alt: string = cleanText(element.getAttribute("alt"));
    if (alt) return { name: alt, source: "alt" };
  }
  if (tagName === "input" && VALUE_NAMED_INPUT_TYPES.has(type)) {
    const value: string =
      cleanText(element.getAttribute("value")) ||
      (SELF_NAMING_INPUT_TYPES.has(type) ? type : "");
    if (value) return { name: value, source: "value" };
  }
  const title: string = cleanText(element.getAttribute("title"));
  if (title) return { name: title, source: "title" };
  const placeholder: string = cleanText(element.getAttribute("placeholder"));
  return placeholder
    ? { name: placeholder, source: "placeholder" }
    : { name: "", source: "none" };
};

export const computeAccessibleName = (element: Element): AccessibleName => {
  const referenced: string = referencedText(element, element);
  if (referenced) return { name: referenced, source: "aria-labelledby" };
  const label: string = cleanText(element.getAttribute("aria-label"));
  if (label) return { name: label, source: "aria-label" };
  const tagName: string = element.tagName.toLowerCase();
  if (tagName === "input" || tagName === "select" || tagName === "textarea") {
    return fieldName(element);
  }
  if (tagName === "img" || tagName === "area" || tagName === "svg") {
    const alternative: string = ownText(element, 0, element);
    return alternative
      ? { name: alternative, source: tagName === "svg" ? "content" : "alt" }
      : { name: "", source: "none" };
  }
  const title: string = cleanText(element.getAttribute("title"));
  if (!NO_NAME_FROM_CONTENT_ROLES.has(roleOf(element))) {
    const content: string = contentText(element, 0, element);
    if (content) return { name: content, source: "content" };
  }
  return title
    ? { name: title, source: "title" }
    : { name: "", source: "none" };
};

export const getAccessibleName = (element: Element): string =>
  computeAccessibleName(element).name;
