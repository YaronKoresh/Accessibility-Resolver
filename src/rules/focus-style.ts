export interface FocusedStyle {
  outlineWidth: string;
  outlineStyle: string;
  outlineColor: string;
  outlineOffset: string;
  boxShadow: string;
  fromFocusRule: boolean;
}

type FocusProperty =
  | "outlineWidth"
  | "outlineStyle"
  | "outlineColor"
  | "outlineOffset"
  | "boxShadow";

const LONGHANDS: ReadonlyArray<[FocusProperty, string]> = [
  ["outlineWidth", "outline-width"],
  ["outlineStyle", "outline-style"],
  ["outlineColor", "outline-color"],
  ["outlineOffset", "outline-offset"],
  ["boxShadow", "box-shadow"],
];

const OUTLINE_STYLES: ReadonlySet<string> = new Set<string>([
  "none",
  "hidden",
  "auto",
  "dotted",
  "dashed",
  "solid",
  "double",
  "groove",
  "ridge",
  "inset",
  "outset",
]);

const OUTLINE_WIDTH_KEYWORDS: Readonly<Record<string, string>> = {
  thin: "1px",
  medium: "3px",
  thick: "5px",
};

const FOCUS_IN_LAST_COMPOUND: RegExp =
  /:focus(?:-visible)?(?![-\w])(?=[^\s>+~]*$)/;
const FOCUS_PSEUDO: RegExp = /:focus(?:-visible)?(?![-\w])/g;

const splitSelectorList = (selectorText: string): string[] => {
  const selectors: string[] = [];
  let depth: number = 0;
  let current: string = "";
  for (const char of selectorText) {
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) {
      selectors.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) selectors.push(current.trim());
  return selectors;
};

const focusRuleMatches = (element: Element, selectorText: string): boolean =>
  splitSelectorList(selectorText).some((selector: string): boolean => {
    if (!FOCUS_IN_LAST_COMPOUND.test(selector)) return false;
    let unfocused: string = selector.replace(FOCUS_PSEUDO, "").trim();
    if (!unfocused || /[\s>+~]$/.test(unfocused)) unfocused += "*";
    try {
      return element.matches(unfocused);
    } catch {
      return false;
    }
  });

const tokenizeValue = (value: string): string[] => {
  const tokens: string[] = [];
  let depth: number = 0;
  let current: string = "";
  for (const char of value) {
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    if (/\s/.test(char) && depth === 0) {
      if (current) tokens.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current) tokens.push(current);
  return tokens;
};

const parseOutlineShorthand = (
  value: string,
): Partial<Record<FocusProperty, string>> => {
  const parsed: Partial<Record<FocusProperty, string>> = {};
  for (const token of tokenizeValue(value.trim())) {
    const lower: string = token.toLowerCase();
    if (OUTLINE_STYLES.has(lower)) {
      parsed.outlineStyle = lower;
    } else if (OUTLINE_WIDTH_KEYWORDS[lower]) {
      parsed.outlineWidth = OUTLINE_WIDTH_KEYWORDS[lower];
    } else if (/^[+-]?(?:\d+\.?\d*|\.\d+)[a-z]*$/i.test(token)) {
      parsed.outlineWidth = token;
    } else {
      parsed.outlineColor = token;
    }
  }
  if (value.trim() && !parsed.outlineStyle) parsed.outlineStyle = "none";
  return parsed;
};

const collectRules = (rules: CSSRuleList | undefined): CSSStyleRule[] => {
  const collected: CSSStyleRule[] = [];
  for (const rule of Array.from(rules ?? [])) {
    const media: MediaList | undefined = (rule as CSSMediaRule).media;
    if (
      media?.mediaText &&
      typeof window.matchMedia === "function" &&
      !window.matchMedia(media.mediaText).matches
    ) {
      continue;
    }
    if ((rule as CSSStyleRule).selectorText !== undefined) {
      collected.push(rule as CSSStyleRule);
    }
    const nested: CSSRuleList | undefined = (rule as CSSGroupingRule).cssRules;
    if (nested) collected.push(...collectRules(nested));
  }
  return collected;
};

const readRules = (sheet: CSSStyleSheet): CSSRuleList | undefined => {
  try {
    return sheet.cssRules;
  } catch {
    return undefined;
  }
};

const styleSheetsFor = (element: Element): CSSStyleSheet[] => {
  const root: Node = element.getRootNode?.() ?? document;
  const sheets: CSSStyleSheet[] = [];
  const add = (owner: Document | ShadowRoot): void => {
    const ownSheets: CSSStyleSheet[] = owner.styleSheets
      ? Array.from(owner.styleSheets)
      : Array.from(owner.querySelectorAll("style, link[rel~='stylesheet']"))
          .map(
            (node: Element): CSSStyleSheet | null =>
              (node as HTMLStyleElement).sheet,
          )
          .filter((sheet: CSSStyleSheet | null): boolean => Boolean(sheet));
    sheets.push(...ownSheets);
    sheets.push(...(owner.adoptedStyleSheets ?? []));
  };
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    add(root);
  } else {
    add(element.ownerDocument ?? document);
  }
  return sheets;
};

export const getFocusedStyle = (element: Element): FocusedStyle => {
  const computed: CSSStyleDeclaration = window.getComputedStyle(element);
  const style: FocusedStyle = {
    outlineWidth: computed.outlineWidth,
    outlineStyle: computed.outlineStyle,
    outlineColor: computed.outlineColor,
    outlineOffset: computed.outlineOffset,
    boxShadow: computed.boxShadow,
    fromFocusRule: false,
  };
  const important: Set<FocusProperty> = new Set<FocusProperty>();

  const apply = (
    property: FocusProperty,
    value: string,
    isImportant: boolean,
  ): void => {
    if (!value) return;
    if (important.has(property) && !isImportant) return;
    style[property] = value;
    style.fromFocusRule = true;
    if (isImportant) important.add(property);
  };

  for (const sheet of styleSheetsFor(element)) {
    for (const rule of collectRules(readRules(sheet))) {
      if (!focusRuleMatches(element, rule.selectorText)) continue;
      const declaration: CSSStyleDeclaration = rule.style;
      const shorthand: string = declaration.getPropertyValue("outline");
      if (shorthand) {
        const isImportant: boolean =
          declaration.getPropertyPriority("outline") === "important";
        const parsed: Partial<Record<FocusProperty, string>> =
          parseOutlineShorthand(shorthand);
        for (const [property, value] of Object.entries(parsed)) {
          apply(property as FocusProperty, value, isImportant);
        }
      }
      for (const [property, cssName] of LONGHANDS) {
        apply(
          property,
          declaration.getPropertyValue(cssName),
          declaration.getPropertyPriority(cssName) === "important",
        );
      }
    }
  }

  return style;
};
