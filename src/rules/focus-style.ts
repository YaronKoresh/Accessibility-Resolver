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

const FOCUS_PSEUDO_ONCE: RegExp = /:focus(?:-visible)?(?![-\w])/;
const COMBINATOR_CHARS: ReadonlySet<string> = new Set<string>([">", "+", "~"]);

const isCompoundBoundary = (char: string): boolean =>
  COMBINATOR_CHARS.has(char) || char.trim() === "";

const lastCompoundOf = (selector: string): string => {
  let start: number = selector.length;
  while (start > 0 && !isCompoundBoundary(selector[start - 1])) start -= 1;
  return selector.slice(start);
};

export const hasFocusInLastCompound = (selector: string): boolean =>
  FOCUS_PSEUDO_ONCE.test(lastCompoundOf(selector));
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

const focusSelectorMatches = (element: Element, selector: string): boolean => {
  if (!hasFocusInLastCompound(selector)) return false;
  let unfocused: string = selector.replace(FOCUS_PSEUDO, "").trim();
  if (!unfocused || /[\s>+~]$/.test(unfocused)) unfocused += "*";
  try {
    return element.matches(unfocused);
  } catch {
    return false;
  }
};

const focusRuleMatches = (element: Element, selectorText: string): boolean =>
  splitSelectorList(selectorText).some((selector: string): boolean =>
    focusSelectorMatches(element, selector),
  );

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

interface CachedRule {
  rule: CSSStyleRule;
  hasFocusPseudo: boolean;
  declaresOutline: boolean;
}

interface CachedSheet {
  length: number;
  rules: CachedRule[];
}

let styleCacheDepth: number = 0;
let sheetCache: WeakMap<CSSStyleSheet, CachedSheet> = new WeakMap<
  CSSStyleSheet,
  CachedSheet
>();

export const withStyleCache = <T>(run: () => T): T => {
  if (styleCacheDepth === 0) sheetCache = new WeakMap();
  styleCacheDepth += 1;
  try {
    return run();
  } finally {
    styleCacheDepth -= 1;
    if (styleCacheDepth === 0) sheetCache = new WeakMap();
  }
};

const buildCachedRules = (rules: CSSRuleList | undefined): CachedRule[] =>
  collectRules(rules).map((rule: CSSStyleRule): CachedRule => ({
    rule,
    hasFocusPseudo: rule.selectorText.includes(":focus"),
    declaresOutline: (rule.style?.cssText ?? "").includes("outline"),
  }));

const cachedRulesFor = (sheet: CSSStyleSheet): CachedRule[] => {
  const rules: CSSRuleList | undefined = readRules(sheet);
  if (styleCacheDepth === 0) return buildCachedRules(rules);
  const cached: CachedSheet | undefined = sheetCache.get(sheet);
  if (cached && cached.length === (rules?.length ?? 0)) return cached.rules;
  const built: CachedRule[] = buildCachedRules(rules);
  sheetCache.set(sheet, { length: rules?.length ?? 0, rules: built });
  return built;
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

const MAX_VARIABLE_SUBSTITUTIONS = 20 as const;
const VARIABLE_FUNCTION = "var(" as const;

export const resolveCssVariables = (
  value: string,
  element: Element,
): string => {
  let resolved: string = value;
  for (let pass: number = 0; pass < MAX_VARIABLE_SUBSTITUTIONS; pass++) {
    const start: number = resolved.toLowerCase().lastIndexOf(VARIABLE_FUNCTION);
    if (start === -1) return resolved;
    const end: number = readBalanced(
      resolved,
      start + VARIABLE_FUNCTION.length - 1,
    );
    const argument: string = resolved.slice(
      start + VARIABLE_FUNCTION.length,
      end,
    );
    const comma: number = argument.indexOf(",");
    const name: string = (
      comma === -1 ? argument : argument.slice(0, comma)
    ).trim();
    const fallback: string =
      comma === -1 ? "" : argument.slice(comma + 1).trim();
    const declared: string = window
      .getComputedStyle(element)
      .getPropertyValue(name)
      .trim();
    resolved = `${resolved.slice(0, start)}${declared || fallback}${resolved.slice(end + 1)}`;
  }
  return resolved;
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
    const resolved: string = resolveCssVariables(value, element);
    if (!resolved) return;
    style[property] = resolved;
    style.fromFocusRule = true;
    if (isImportant) important.add(property);
  };

  for (const sheet of styleSheetsFor(element)) {
    for (const { rule, hasFocusPseudo } of cachedRulesFor(sheet)) {
      if (!hasFocusPseudo || !focusRuleMatches(element, rule.selectorText)) {
        continue;
      }
      const declaration: CSSStyleDeclaration = rule.style;
      const shorthand: string = declaration.getPropertyValue("outline");
      if (shorthand) {
        const isImportant: boolean =
          declaration.getPropertyPriority("outline") === "important";
        const parsed: Partial<Record<FocusProperty, string>> =
          parseOutlineShorthand(resolveCssVariables(shorthand, element));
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

  const inlineStyle: CSSStyleDeclaration | undefined = (
    element as Partial<ElementCSSInlineStyle>
  ).style;
  if (inlineStyle) {
    const shorthand: string = inlineStyle.getPropertyValue("outline");
    if (
      shorthand &&
      inlineStyle.getPropertyPriority("outline") === "important"
    ) {
      Object.assign(
        style,
        parseOutlineShorthand(resolveCssVariables(shorthand, element)),
      );
    }
    for (const [property, cssName] of LONGHANDS) {
      const value: string = resolveCssVariables(
        inlineStyle.getPropertyValue(cssName),
        element,
      );
      if (value && inlineStyle.getPropertyPriority(cssName) === "important") {
        style[property] = value;
      }
    }
  }

  return style;
};

export interface FocusIndicatorState {
  outlineSuppressed: boolean;
  hasReplacement: boolean;
}

type OutlineProperty = "outlineWidth" | "outlineStyle" | "outlineColor";

const OUTLINE_LONGHANDS: ReadonlyArray<[OutlineProperty, string]> = [
  ["outlineWidth", "outline-width"],
  ["outlineStyle", "outline-style"],
  ["outlineColor", "outline-color"],
];

export const hasNegatedFocus = (selector: string): boolean =>
  selector.split(")").some((segment: string): boolean => {
    const negation: number = segment.indexOf(":not(");
    return negation !== -1 && segment.indexOf(":focus", negation + 5) !== -1;
  });
const DEFAULT_RESTORING_KEYWORDS: ReadonlySet<string> = new Set<string>([
  "revert",
  "revert-layer",
]);
const SUPPRESSING_OUTLINE_STYLES: ReadonlySet<string> = new Set<string>([
  "none",
  "hidden",
  "initial",
  "unset",
]);
const EMPTY_BOX_SHADOWS: ReadonlySet<string> = new Set<string>([
  "none",
  "initial",
  "unset",
]);
const REPLACEMENT_PROPERTY: RegExp =
  /^(?:border(?!-(?:radius|collapse|spacing|image)|-[a-z-]+-radius)|background|text-decoration)/;

const selectorMatches = (element: Element, selector: string): boolean => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};

const RELATED_FOCUS_PSEUDO: RegExp = /:focus(?:-visible|-within)?(?![-\w])/;
const RELATED_FOCUS_PSEUDOS: RegExp = /:focus(?:-visible|-within)?(?![-\w])/g;
const FOCUS_WITHIN_PSEUDO: RegExp = /:focus-within(?![-\w])/;
const LEGACY_TRAILING_PSEUDO_ELEMENTS: ReadonlySet<string> = new Set<string>([
  "before",
  "after",
  "first-line",
  "first-letter",
]);
const NAME_CHAR: RegExp = /^[\w-]$/;

export const stripTrailingPseudoElement = (selector: string): string => {
  let end: number = selector.length;
  if (selector.endsWith(")")) {
    const open: number = selector.lastIndexOf("(");
    if (open <= 0) return selector;
    end = open;
  }
  let start: number = end;
  while (start > 0 && NAME_CHAR.test(selector[start - 1])) start -= 1;
  if (start === end) return selector;
  if (selector.slice(start - 2, start) === "::") {
    return selector.slice(0, start - 2);
  }
  const isLegacy: boolean =
    end === selector.length &&
    selector[start - 1] === ":" &&
    LEGACY_TRAILING_PSEUDO_ELEMENTS.has(
      selector.slice(start, end).toLowerCase(),
    );
  return isLegacy ? selector.slice(0, start - 1) : selector;
};
const SPECIFICITY_ID = 1000000 as const;
const SPECIFICITY_CLASS = 1000 as const;
const SELECTOR_LIST_PSEUDOS: ReadonlySet<string> = new Set<string>([
  "is",
  "not",
  "has",
  "matches",
  "-webkit-any",
  "-moz-any",
]);
const LEGACY_PSEUDO_ELEMENTS: ReadonlySet<string> = new Set<string>([
  "before",
  "after",
  "first-line",
  "first-letter",
]);

interface SelectorParts {
  compounds: string[];
  combinators: string[];
}

const splitCompounds = (selector: string): SelectorParts => {
  const compounds: string[] = [];
  const combinators: string[] = [];
  let depth: number = 0;
  let current: string = "";
  let pending: string = "";
  for (const char of selector.trim()) {
    if (char === "(" || char === "[") depth++;
    if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    const isCombinator: boolean =
      depth === 0 && (/\s/.test(char) || ">+~".includes(char));
    if (!isCombinator) {
      if (pending && compounds.length > 0) {
        combinators.push(pending.trim() || " ");
      }
      pending = "";
      current += char;
      continue;
    }
    if (current) {
      compounds.push(current);
      current = "";
    }
    if (compounds.length === 0 && !/\s/.test(char)) compounds.push("");
    pending += char;
  }
  if (current) compounds.push(current);
  return { compounds, combinators };
};

const readBalanced = (text: string, start: number): number => {
  let depth: number = 0;
  for (let index: number = start; index < text.length; index++) {
    if (text[index] === "(") depth++;
    if (text[index] === ")") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return text.length - 1;
};

const getSpecificity = (selector: string): number => {
  let specificity: number = 0;
  let index: number = 0;
  let atCompoundStart: boolean = true;
  while (index < selector.length) {
    const char: string = selector[index];
    const rest: string = selector.slice(index);
    if (char === "#" || char === ".") {
      const name: string = /^.[^\s>+~#.:[\]()]*/.exec(rest)?.[0] ?? char;
      specificity += char === "#" ? SPECIFICITY_ID : SPECIFICITY_CLASS;
      index += name.length;
      atCompoundStart = false;
    } else if (char === "[") {
      const end: number = selector.indexOf("]", index);
      specificity += SPECIFICITY_CLASS;
      index = end === -1 ? selector.length : end + 1;
      atCompoundStart = false;
    } else if (char === ":") {
      const isElement: boolean = selector[index + 1] === ":";
      const nameStart: number = index + (isElement ? 2 : 1);
      const name: string = (
        /^[\w-]*/.exec(selector.slice(nameStart))?.[0] ?? ""
      ).toLowerCase();
      index = nameStart + name.length;
      let argument: string | null = null;
      if (selector[index] === "(") {
        const end: number = readBalanced(selector, index);
        argument = selector.slice(index + 1, end);
        index = end + 1;
      }
      if (isElement || LEGACY_PSEUDO_ELEMENTS.has(name)) {
        specificity += 1;
      } else if (argument !== null && SELECTOR_LIST_PSEUDOS.has(name)) {
        specificity += Math.max(
          0,
          ...splitSelectorList(argument).map(getSpecificity),
        );
      } else if (name !== "where") {
        specificity += SPECIFICITY_CLASS;
      }
      atCompoundStart = false;
    } else if (/[\s>+~]/.test(char)) {
      index++;
      atCompoundStart = true;
    } else {
      const name: string = /^[^\s>+~#.:[\]()]+/.exec(rest)?.[0] ?? char;
      if (atCompoundStart && name !== "*" && /[^\d*|]/.test(name[0])) {
        specificity += 1;
      }
      index += name.length;
      atCompoundStart = false;
    }
  }
  return specificity;
};

const stripFocusPseudos = (compound: string): string =>
  compound.replace(RELATED_FOCUS_PSEUDOS, "") || "*";

const followCombinator = (
  origin: Element,
  combinator: string,
  compound: string,
): Element[] => {
  if (combinator === "+") {
    const next: Element | null = origin.nextElementSibling;
    return next && selectorMatches(next, compound) ? [next] : [];
  }
  if (combinator === "~") {
    const siblings: Element[] = [];
    let next: Element | null = origin.nextElementSibling;
    while (next) {
      if (selectorMatches(next, compound)) siblings.push(next);
      next = next.nextElementSibling;
    }
    return siblings;
  }
  if (combinator === ">") {
    return Array.from(origin.children).filter((child: Element): boolean =>
      selectorMatches(child, compound),
    );
  }
  try {
    return Array.from(origin.querySelectorAll(compound));
  } catch {
    return [];
  }
};

const RELATIONAL_PSEUDO = ":has(" as const;
const FOCUS_PROBE_ATTRIBUTE = "data-ar-focus-probe" as const;
const FOCUS_PROBE_SELECTOR = `[${FOCUS_PROBE_ATTRIBUTE}]` as const;

interface TextRange {
  start: number;
  end: number;
}

const relationalArgumentRanges = (selector: string): TextRange[] => {
  const ranges: TextRange[] = [];
  const lower: string = selector.toLowerCase();
  let from: number = lower.indexOf(RELATIONAL_PSEUDO);
  while (from !== -1) {
    const open: number = from + RELATIONAL_PSEUDO.length - 1;
    const end: number = readBalanced(selector, open);
    ranges.push({ start: open + 1, end });
    from = lower.indexOf(RELATIONAL_PSEUDO, end);
  }
  return ranges;
};

export const hasFocusInsideRelationalPseudo = (selector: string): boolean =>
  relationalArgumentRanges(selector).some((range: TextRange): boolean =>
    RELATED_FOCUS_PSEUDO.test(selector.slice(range.start, range.end)),
  );

const toFocusProbeSelector = (selector: string): string => {
  const ranges: TextRange[] = relationalArgumentRanges(selector);
  return selector.replace(
    RELATED_FOCUS_PSEUDOS,
    (pseudo: string, offset: number): string => {
      const insideRelational: boolean = ranges.some(
        (range: TextRange): boolean =>
          offset >= range.start && offset < range.end,
      );
      return pseudo === ":focus-within" && !insideRelational
        ? `:is(${FOCUS_PROBE_SELECTOR}, :has(${FOCUS_PROBE_SELECTOR}))`
        : FOCUS_PROBE_SELECTOR;
    },
  );
};

const probedFocusSelectorMatches = (
  element: Element,
  selector: string,
): boolean => {
  const root: Node = element.getRootNode?.() ?? document;
  const scope: ParentNode =
    typeof (root as ParentNode).querySelector === "function"
      ? (root as ParentNode)
      : document;
  const probeSelector: string = toFocusProbeSelector(
    stripTrailingPseudoElement(selector.trim()),
  );
  const hadProbe: boolean = element.hasAttribute(FOCUS_PROBE_ATTRIBUTE);
  element.setAttribute(FOCUS_PROBE_ATTRIBUTE, "");
  try {
    const styled: Element | null = scope.querySelector(probeSelector);
    return styled !== null && styled !== element;
  } catch {
    return false;
  } finally {
    if (!hadProbe) element.removeAttribute(FOCUS_PROBE_ATTRIBUTE);
  }
};

const relatedFocusSelectorMatches = (
  element: Element,
  selector: string,
): boolean => {
  if (hasFocusInsideRelationalPseudo(selector)) {
    return probedFocusSelectorMatches(element, selector);
  }
  const parts: SelectorParts = splitCompounds(
    stripTrailingPseudoElement(selector.trim()),
  );
  let focusIndex: number = -1;
  parts.compounds.forEach((compound: string, index: number): void => {
    if (RELATED_FOCUS_PSEUDO.test(compound)) focusIndex = index;
  });
  if (focusIndex === -1) return false;

  let prefix: string = "";
  for (let index: number = 0; index <= focusIndex; index++) {
    const combinator: string = index === 0 ? "" : parts.combinators[index - 1];
    prefix += `${combinator === " " ? " " : ` ${combinator} `}${stripFocusPseudos(parts.compounds[index])}`;
  }
  prefix = prefix.trim();

  let subjects: Element[] = [];
  if (FOCUS_WITHIN_PSEUDO.test(parts.compounds[focusIndex])) {
    let ancestor: Element | null = element;
    while (ancestor) {
      if (selectorMatches(ancestor, prefix)) subjects.push(ancestor);
      ancestor = ancestor.parentElement;
    }
  } else if (selectorMatches(element, prefix)) {
    subjects.push(element);
  }

  for (
    let index: number = focusIndex + 1;
    index < parts.compounds.length && subjects.length > 0;
    index++
  ) {
    const compound: string = stripFocusPseudos(parts.compounds[index]);
    const combinator: string = parts.combinators[index - 1];
    subjects = subjects.flatMap((subject: Element): Element[] =>
      followCombinator(subject, combinator, compound),
    );
  }
  return subjects.length > 0;
};

const hasUnresolvedOutlineStyle = (shorthand: string): boolean =>
  shorthand.toLowerCase().includes("var(") &&
  !tokenizeValue(shorthand).some((token: string): boolean =>
    OUTLINE_STYLES.has(token.toLowerCase()),
  );

const declaresVisibleOutline = (declaration: CSSStyleDeclaration): boolean => {
  const shorthand: string = declaration
    .getPropertyValue("outline")
    .trim()
    .toLowerCase();
  const style: string =
    declaration.getPropertyValue("outline-style").trim().toLowerCase() ||
    (hasUnresolvedOutlineStyle(shorthand)
      ? "auto"
      : (parseOutlineShorthand(shorthand).outlineStyle ?? ""));
  const width: string = declaration
    .getPropertyValue("outline-width")
    .trim()
    .toLowerCase();
  const color: string = declaration
    .getPropertyValue("outline-color")
    .trim()
    .toLowerCase();
  return (
    style !== "" &&
    !SUPPRESSING_OUTLINE_STYLES.has(style) &&
    parseFloat(width) !== 0 &&
    color !== "transparent" &&
    !/(?:^|\s)(?:0[a-z%]*|transparent)(?:\s|$)/.test(shorthand)
  );
};

const declaresReplacement = (
  declaration: CSSStyleDeclaration,
  ignoreBoxShadow: boolean = false,
): boolean => {
  const boxShadow: string = declaration
    .getPropertyValue("box-shadow")
    .trim()
    .toLowerCase();
  if (!ignoreBoxShadow && boxShadow && !EMPTY_BOX_SHADOWS.has(boxShadow)) {
    return true;
  }
  for (let index: number = 0; index < declaration.length; index++) {
    if (REPLACEMENT_PROPERTY.test(declaration.item(index).toLowerCase())) {
      return true;
    }
  }
  return false;
};

interface MatchedDeclaration {
  declaration: CSSStyleDeclaration;
  specificity: number;
  order: number;
}

export const getFocusIndicatorState = (
  element: Element,
): FocusIndicatorState => {
  const outline: Partial<Record<OutlineProperty, string>> = {};
  const important: Set<OutlineProperty> = new Set<OutlineProperty>();
  let hasReplacement: boolean = false;

  const apply = (
    property: OutlineProperty,
    value: string | undefined,
    isImportant: boolean,
  ): void => {
    if (!value) return;
    if (important.has(property) && !isImportant) return;
    outline[property] = value.trim().toLowerCase();
    if (isImportant) important.add(property);
  };

  const applyDeclaration = (declaration: CSSStyleDeclaration): void => {
    const shorthand: string = declaration.getPropertyValue("outline").trim();
    if (shorthand) {
      const isImportant: boolean =
        declaration.getPropertyPriority("outline") === "important" ||
        declaration.getPropertyPriority("outline-style") === "important";
      if (
        DEFAULT_RESTORING_KEYWORDS.has(shorthand.toLowerCase()) ||
        hasUnresolvedOutlineStyle(shorthand)
      ) {
        apply("outlineStyle", "auto", isImportant);
        apply("outlineWidth", "medium", isImportant);
        apply("outlineColor", "currentcolor", isImportant);
      } else {
        const parsed: Partial<Record<FocusProperty, string>> =
          parseOutlineShorthand(shorthand);
        for (const [property] of OUTLINE_LONGHANDS) {
          apply(property, parsed[property], isImportant);
        }
      }
    }
    for (const [property, cssName] of OUTLINE_LONGHANDS) {
      const value: string = declaration.getPropertyValue(cssName).trim();
      apply(
        property,
        (DEFAULT_RESTORING_KEYWORDS.has(value.toLowerCase()) ||
          value.toLowerCase().includes("var(")) &&
          property === "outlineStyle"
          ? "auto"
          : value,
        declaration.getPropertyPriority(cssName) === "important",
      );
    }
  };

  const matched: MatchedDeclaration[] = [];
  const inlineStyle: CSSStyleDeclaration | undefined = (
    element as Partial<ElementCSSInlineStyle>
  ).style;
  const inlineRemovesBoxShadow: boolean =
    inlineStyle !== undefined &&
    inlineStyle.getPropertyPriority("box-shadow") === "important" &&
    EMPTY_BOX_SHADOWS.has(
      inlineStyle.getPropertyValue("box-shadow").trim().toLowerCase(),
    );

  for (const sheet of styleSheetsFor(element)) {
    for (const { rule, hasFocusPseudo, declaresOutline } of cachedRulesFor(
      sheet,
    )) {
      if (!hasFocusPseudo && !declaresOutline) continue;
      const selectors: string[] = splitSelectorList(rule.selectorText).filter(
        (selector: string): boolean => !hasNegatedFocus(selector),
      );
      const focusSelectors: string[] = selectors.filter(
        (selector: string): boolean => focusSelectorMatches(element, selector),
      );
      const baseSelectors: string[] = selectors.filter(
        (selector: string): boolean =>
          !RELATED_FOCUS_PSEUDO.test(selector) &&
          selectorMatches(element, selector),
      );
      const relatedSelectors: string[] = selectors.filter(
        (selector: string): boolean => !focusSelectors.includes(selector),
      );
      const applying: string[] = [...focusSelectors, ...baseSelectors];
      if (applying.length > 0) {
        matched.push({
          declaration: rule.style,
          specificity: Math.max(...applying.map(getSpecificity)),
          order: matched.length,
        });
      }
      if (
        focusSelectors.length > 0 &&
        declaresReplacement(rule.style, inlineRemovesBoxShadow)
      ) {
        hasReplacement = true;
      }
      if (
        !hasReplacement &&
        (declaresReplacement(rule.style) ||
          declaresVisibleOutline(rule.style)) &&
        relatedSelectors.some((selector: string): boolean =>
          relatedFocusSelectorMatches(element, selector),
        )
      ) {
        hasReplacement = true;
      }
    }
  }

  matched.sort(
    (left: MatchedDeclaration, right: MatchedDeclaration): number =>
      left.specificity - right.specificity || left.order - right.order,
  );
  for (const entry of matched) applyDeclaration(entry.declaration);
  if (inlineStyle) applyDeclaration(inlineStyle);

  const outlineSuppressed: boolean =
    SUPPRESSING_OUTLINE_STYLES.has(outline.outlineStyle ?? "") ||
    parseFloat(outline.outlineWidth ?? "") === 0 ||
    outline.outlineColor === "transparent";

  return { outlineSuppressed, hasReplacement };
};
