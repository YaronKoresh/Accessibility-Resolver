export type AutoFixChangeKind = "attribute" | "style" | "class" | "other";

export interface AutoFixChange {
  kind: AutoFixChangeKind;

  name: string;

  before: string | null;

  after: string | null;
}

export interface AutoFixRecord {
  description: string;

  changes: AutoFixChange[];
}

export interface ElementSnapshot {
  attributes: Map<string, string>;

  styles: Map<string, string>;
}

const readInlineStyles = (element: Element): Map<string, string> => {
  const styles: Map<string, string> = new Map<string, string>();
  const declaration: CSSStyleDeclaration | undefined = (
    element as Partial<ElementCSSInlineStyle>
  ).style;
  if (!declaration) return styles;
  for (let index: number = 0; index < declaration.length; index++) {
    const name: string = declaration.item(index);
    const value: string = declaration.getPropertyValue(name);
    const priority: string = declaration.getPropertyPriority(name);
    styles.set(name, priority ? `${value} !${priority}` : value);
  }
  return styles;
};

export const snapshotElement = (element: Element): ElementSnapshot => {
  const attributes: Map<string, string> = new Map<string, string>();
  for (const attribute of Array.from(element.attributes)) {
    if (attribute.name !== "style") {
      attributes.set(attribute.name, attribute.value);
    }
  }
  return { attributes, styles: readInlineStyles(element) };
};

const diffMaps = (
  kindOf: (name: string) => AutoFixChangeKind,
  before: Map<string, string>,
  after: Map<string, string>,
): AutoFixChange[] => {
  const changes: AutoFixChange[] = [];
  const names: Set<string> = new Set<string>([
    ...before.keys(),
    ...after.keys(),
  ]);
  for (const name of names) {
    const previous: string | null = before.get(name) ?? null;
    const next: string | null = after.get(name) ?? null;
    if (previous !== next) {
      changes.push({ kind: kindOf(name), name, before: previous, after: next });
    }
  }
  return changes;
};

export const diffElementSnapshots = (
  before: ElementSnapshot,
  after: ElementSnapshot,
): AutoFixChange[] => {
  return [
    ...diffMaps(
      (name: string): AutoFixChangeKind =>
        name === "class" ? "class" : "attribute",
      before.attributes,
      after.attributes,
    ),
    ...diffMaps((): AutoFixChangeKind => "style", before.styles, after.styles),
  ];
};

export const captureElementFix = <T>(
  element: Element,
  apply: () => T,
): { result: T; changes: AutoFixChange[] } => {
  const before: ElementSnapshot = snapshotElement(element);
  const result: T = apply();
  return {
    result,
    changes: diffElementSnapshots(before, snapshotElement(element)),
  };
};

export const formatAutoFixChange = (change: AutoFixChange): string => {
  const quote: boolean = change.kind === "attribute" || change.kind === "class";
  const show = (value: string | null): string => {
    if (value === null) return "(none)";
    return quote ? `"${value}"` : value;
  };
  return `${change.kind} ${change.name}: ${show(change.before)} -> ${show(change.after)}`;
};

export const cloneAutoFixRecord = (record: AutoFixRecord): AutoFixRecord => ({
  description: record.description,
  changes: record.changes.map((change: AutoFixChange): AutoFixChange => ({
    ...change,
  })),
});

const IMPORTANT_KEYWORD = "important" as const;

export const splitStylePriority = (
  value: string,
): { value: string; priority: string } => {
  const trimmed: string = value.trim();
  if (trimmed.toLowerCase().endsWith(IMPORTANT_KEYWORD)) {
    const rest: string = trimmed
      .slice(0, trimmed.length - IMPORTANT_KEYWORD.length)
      .trimEnd();
    if (rest.endsWith("!")) {
      return { value: rest.slice(0, -1).trim(), priority: "important" };
    }
  }
  return { value: trimmed, priority: "" };
};

export const revertElementChanges = (
  element: Element,
  changes: AutoFixChange[],
): void => {
  const declaration: CSSStyleDeclaration | undefined = (
    element as Partial<ElementCSSInlineStyle>
  ).style;
  for (const change of changes) {
    if (change.kind === "attribute" || change.kind === "class") {
      if (change.before === null) {
        element.removeAttribute(change.name);
      } else {
        element.setAttribute(change.name, change.before);
      }
    } else if (change.kind === "style" && declaration) {
      if (change.before === null) {
        declaration.removeProperty(change.name);
      } else {
        const previous: { value: string; priority: string } =
          splitStylePriority(change.before);
        declaration.setProperty(change.name, previous.value, previous.priority);
      }
    }
  }
  if (
    declaration &&
    declaration.length === 0 &&
    element.getAttribute("style") === "" &&
    !changes.some(
      (change: AutoFixChange): boolean =>
        change.kind === "style" && change.before !== null,
    )
  ) {
    element.removeAttribute("style");
  }
};
