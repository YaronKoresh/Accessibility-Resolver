import {
  getRootNode,
  isInShadowDOM,
  querySelectorAllWithShadow,
} from "./shadow-dom";

export const ARIA_ID_REFERENCE_ATTRIBUTES = [
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns",
] as const;

export const ARIA_MULTI_ID_REFERENCE_ATTRIBUTES = [
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns",
] as const;

export const ARIA_ATTRIBUTES: ReadonlySet<string> = new Set<string>([
  "aria-actions",
  "aria-activedescendant",
  "aria-atomic",
  "aria-autocomplete",
  "aria-braillelabel",
  "aria-brailleroledescription",
  "aria-busy",
  "aria-checked",
  "aria-colcount",
  "aria-colindex",
  "aria-colindextext",
  "aria-colspan",
  "aria-controls",
  "aria-current",
  "aria-describedby",
  "aria-description",
  "aria-details",
  "aria-disabled",
  "aria-dropeffect",
  "aria-errormessage",
  "aria-expanded",
  "aria-flowto",
  "aria-grabbed",
  "aria-haspopup",
  "aria-hidden",
  "aria-invalid",
  "aria-keyshortcuts",
  "aria-label",
  "aria-labelledby",
  "aria-level",
  "aria-live",
  "aria-modal",
  "aria-multiline",
  "aria-multiselectable",
  "aria-orientation",
  "aria-owns",
  "aria-placeholder",
  "aria-posinset",
  "aria-pressed",
  "aria-readonly",
  "aria-relevant",
  "aria-required",
  "aria-roledescription",
  "aria-rowcount",
  "aria-rowindex",
  "aria-rowindextext",
  "aria-rowspan",
  "aria-selected",
  "aria-setsize",
  "aria-sort",
  "aria-valuemax",
  "aria-valuemin",
  "aria-valuenow",
  "aria-valuetext",
]);

export interface UnknownARIAAttribute {
  element: Element;

  attribute: string;
}

export interface ARIAValidationResult {
  isValid: boolean;

  attribute: string;

  element: Element;

  referencedIds: string[];

  missingIds: string[];

  unreachableIds: string[];

  foundIds: string[];

  crossesShadowBoundary: boolean;

  expanded: boolean | null;

  suggestions: Record<string, Element>;

  errorMessage?: string;
}

export interface ARIAValidationReport {
  results: ARIAValidationResult[];

  elementsChecked: number;

  validCount: number;

  invalidCount: number;

  missingTargets: ARIAValidationResult[];

  shadowBoundaryCrossings: ARIAValidationResult[];
}

const findElementById = (
  id: string,
  contextElement: Element,
): Element | null => {
  const root: Document | ShadowRoot = getRootNode(contextElement);

  const element: Element | null =
    root.getElementById?.(id) ||
    (root as Document | ShadowRoot).querySelector?.(`#${CSS.escape(id)}`) ||
    null;

  if (element) {
    return element;
  }

  return document.getElementById(id);
};

const findReachableElementById = (
  id: string,
  contextElement: Element,
): Element | null => {
  const element: Element | null = findElementById(id, contextElement);
  if (!element) return null;
  return isInShadowDOM(contextElement) &&
    getRootNode(element) !== getRootNode(contextElement)
    ? null
    : element;
};

export const ARIA_POPUP_REFERENCE_ATTRIBUTES = [
  "aria-activedescendant",
  "aria-controls",
  "aria-owns",
] as const;

const ARIA_POPUP_ROLES: readonly string[] = [
  "listbox",
  "menu",
  "tree",
  "grid",
  "dialog",
];

const MINIMUM_NEAR_MATCH_LENGTH = 3 as const;

export const getARIAExpandedState = (element: Element): boolean | null => {
  const value: string | null = element.getAttribute("aria-expanded");
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
};

const getTokens = (value: string | null): string[] => {
  return (value || "")
    .trim()
    .split(/\s+/)
    .filter((token: string): boolean => token.length > 0);
};

interface ARIAIdEntry {
  element: Element;
  lowerId: string;
}

interface ARIAClassEntry {
  element: Element;
  tokens: string[];
  lowerTokens: string[];
}

interface ARIASuggestionCandidates {
  nearIds: Element[];
  classMatches: Element[] | null;
}

interface ARIARootIndex {
  root: Document | ShadowRoot;
  idEntries: ARIAIdEntry[] | null;
  classEntries: ARIAClassEntry[] | null;
  candidates: Map<string, ARIASuggestionCandidates>;
}

const SUGGESTION_CANDIDATE_LIMIT = 2 as const;

let activeRootIndexes: WeakMap<Document | ShadowRoot, ARIARootIndex> | null =
  null;

const getRootIndex = (root: Document | ShadowRoot): ARIARootIndex => {
  const cached: ARIARootIndex | undefined = activeRootIndexes?.get(root);
  if (cached) return cached;
  const index: ARIARootIndex = {
    root,
    idEntries: null,
    classEntries: null,
    candidates: new Map<string, ARIASuggestionCandidates>(),
  };
  activeRootIndexes?.set(root, index);
  return index;
};

const findNearIdMatches = (
  index: ARIARootIndex,
  missingId: string,
): Element[] => {
  index.idEntries ??= Array.from(index.root.querySelectorAll("[id]"))
    .filter(
      (candidate: Element): boolean =>
        candidate.id.length >= MINIMUM_NEAR_MATCH_LENGTH,
    )
    .map((candidate: Element): ARIAIdEntry => ({
      element: candidate,
      lowerId: candidate.id.toLowerCase(),
    }));
  const lowerId: string = missingId.toLowerCase();
  const matches: Element[] = [];
  if (lowerId.length < MINIMUM_NEAR_MATCH_LENGTH) return matches;
  for (const entry of index.idEntries) {
    if (!entry.lowerId.includes(lowerId) && !lowerId.includes(entry.lowerId)) {
      continue;
    }
    matches.push(entry.element);
    if (matches.length === SUGGESTION_CANDIDATE_LIMIT) break;
  }
  return matches;
};

const findClassMatches = (
  index: ARIARootIndex,
  missingId: string,
): Element[] => {
  index.classEntries ??= Array.from(index.root.querySelectorAll("[class]")).map(
    (element: Element): ARIAClassEntry => {
      const tokens: string[] = getTokens(element.getAttribute("class"));
      return {
        element,
        tokens,
        lowerTokens: tokens.map((token: string): string => token.toLowerCase()),
      };
    },
  );
  const exact: Element[] = [];
  for (const entry of index.classEntries) {
    if (!entry.tokens.includes(missingId)) continue;
    exact.push(entry.element);
    if (exact.length === SUGGESTION_CANDIDATE_LIMIT) break;
  }
  const lowerId: string = missingId.toLowerCase();
  const near: Element[] = [];
  if (
    exact.length < SUGGESTION_CANDIDATE_LIMIT &&
    lowerId.length >= MINIMUM_NEAR_MATCH_LENGTH
  ) {
    for (const entry of index.classEntries) {
      const isNear: boolean = entry.lowerTokens.some(
        (token: string): boolean =>
          token.length >= MINIMUM_NEAR_MATCH_LENGTH &&
          (token.includes(lowerId) || lowerId.includes(token)),
      );
      if (!isNear) continue;
      near.push(entry.element);
      if (near.length === SUGGESTION_CANDIDATE_LIMIT) break;
    }
  }
  return [...exact, ...near];
};

const firstOther = (candidates: Element[], element: Element): Element | null =>
  candidates.find((candidate: Element): boolean => candidate !== element) ||
  null;

const getExpectedPopupRole = (element: Element): string | null => {
  const hasPopup: string = (
    element.getAttribute("aria-haspopup") || ""
  ).toLowerCase();
  if (ARIA_POPUP_ROLES.includes(hasPopup)) return hasPopup;
  if (hasPopup === "true") return "menu";
  return getTokens(element.getAttribute("role")).includes("combobox")
    ? "listbox"
    : null;
};

const hasRole = (candidate: Element, role: string): boolean => {
  return getTokens(
    (candidate.getAttribute("role") || "").toLowerCase(),
  ).includes(role);
};

const findRoleInSubtree = (
  subtree: Element,
  element: Element,
  role: string,
  includeSubtreeRoot: boolean,
): Element | null => {
  const candidates: Element[] = [
    ...(includeSubtreeRoot ? [subtree] : []),
    ...Array.from(subtree.querySelectorAll("[role]")),
  ];
  return (
    candidates.find(
      (candidate: Element): boolean =>
        candidate !== element && hasRole(candidate, role),
    ) || null
  );
};

const findNearestRoleMatch = (
  element: Element,
  role: string,
): Element | null => {
  let current: Element | null = element;
  while (current) {
    let following: Element | null = current.nextElementSibling;
    while (following) {
      const match: Element | null = findRoleInSubtree(
        following,
        element,
        role,
        true,
      );
      if (match) return match;
      following = following.nextElementSibling;
    }
    if (current === element) {
      const inner: Element | null = findRoleInSubtree(
        element,
        element,
        role,
        false,
      );
      if (inner) return inner;
    }
    let preceding: Element | null = current.previousElementSibling;
    while (preceding) {
      const match: Element | null = findRoleInSubtree(
        preceding,
        element,
        role,
        true,
      );
      if (match) return match;
      preceding = preceding.previousElementSibling;
    }
    current = current.parentElement;
  }
  return null;
};

export const suggestARIATarget = (
  element: Element,
  attribute: string,
  missingId: string,
): Element | null => {
  const root: Document | ShadowRoot = getRootNode(element);
  if (typeof root.querySelectorAll !== "function") return null;

  const index: ARIARootIndex = getRootIndex(root);
  let candidates: ARIASuggestionCandidates | undefined =
    index.candidates.get(missingId);
  if (!candidates) {
    candidates = {
      nearIds: findNearIdMatches(index, missingId),
      classMatches: null,
    };
    index.candidates.set(missingId, candidates);
  }
  candidates.classMatches ??= findClassMatches(index, missingId);
  const isPopupReference: boolean = (
    ARIA_POPUP_REFERENCE_ATTRIBUTES as readonly string[]
  ).includes(attribute);
  const expectedRole: string | null = isPopupReference
    ? getExpectedPopupRole(element)
    : null;
  const named: Element[] = [
    ...candidates.nearIds,
    ...candidates.classMatches,
  ].filter((candidate: Element): boolean => candidate !== element);
  const roleMatch: Element | undefined = expectedRole
    ? named.find((candidate: Element): boolean =>
        hasRole(candidate, expectedRole),
      )
    : undefined;
  if (roleMatch) return roleMatch;
  const idMatch: Element | null = firstOther(candidates.nearIds, element);
  if (idMatch) return idMatch;
  const classMatch: Element | null = firstOther(
    candidates.classMatches,
    element,
  );
  if (classMatch) return classMatch;

  return expectedRole ? findNearestRoleMatch(element, expectedRole) : null;
};

export const describeARIATarget = (element: Element): string => {
  const tagName: string = element.tagName.toLowerCase();
  const firstClass: string | undefined = getTokens(
    element.getAttribute("class"),
  )[0];
  const role: string | null = element.getAttribute("role");
  if (element.id) return `<${tagName} id="${element.id}">`;
  if (firstClass) return `<${tagName} class="${firstClass}">`;
  if (role) return `<${tagName} role="${role}">`;
  return `<${tagName}>`;
};

export const validateARIAReference = (
  element: Element,
  attribute: (typeof ARIA_ID_REFERENCE_ATTRIBUTES)[number],
): ARIAValidationResult => {
  const value: string = element.getAttribute(attribute);

  const result: ARIAValidationResult = {
    isValid: true,
    attribute,
    element,
    referencedIds: [],
    missingIds: [],
    unreachableIds: [],
    foundIds: [],
    crossesShadowBoundary: false,
    expanded: getARIAExpandedState(element),
    suggestions: Object.create(null) as Record<string, Element>,
  };

  if (!value || value.trim() === "") {
    return result;
  }

  const isMultiRef: boolean = (
    ARIA_MULTI_ID_REFERENCE_ATTRIBUTES as readonly string[]
  ).includes(attribute);
  const ids: Array<string> = isMultiRef
    ? value
        .trim()
        .split(/\s+/)
        .filter((id: string): boolean => id.length > 0)
    : [value.trim()];

  result.referencedIds = ids;

  for (const id of ids) {
    const referencedElement: Element | null = findElementById(id, element);

    if (!referencedElement) {
      result.missingIds.push(id);
      result.isValid = false;
      const suggestion: Element | null = suggestARIATarget(
        element,
        attribute,
        id,
      );
      if (suggestion) {
        result.suggestions[id] = suggestion;
      }
      continue;
    }

    if (
      isInShadowDOM(element) &&
      getRootNode(element) !== getRootNode(referencedElement)
    ) {
      result.crossesShadowBoundary = true;
      result.unreachableIds.push(id);
      result.isValid = false;
      continue;
    }

    result.foundIds.push(id);
  }

  const problems: string[] = [];
  if (result.missingIds.length > 0) {
    problems.push(`non-existent ID(s): ${result.missingIds.join(", ")}`);
  }
  if (result.unreachableIds.length > 0) {
    problems.push(
      `ID(s) outside its shadow root: ${result.unreachableIds.join(", ")}`,
    );
  }
  if (problems.length > 0) {
    const expandedNote: string =
      result.expanded === null
        ? ""
        : ` (aria-expanded="${String(result.expanded)}")`;
    result.errorMessage = `ARIA reference "${attribute}" points to ${problems.join("; ")}${expandedNote}`;
  }

  return result;
};

export const validateElementARIAReferences = (
  element: Element,
): ARIAValidationResult[] => {
  const results: ARIAValidationResult[] = [];

  for (const attr of ARIA_ID_REFERENCE_ATTRIBUTES) {
    if (element.hasAttribute(attr)) {
      results.push(validateARIAReference(element, attr));
    }
  }

  return results;
};

export const validateARIAReferences = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
): ARIAValidationReport => {
  const report: ARIAValidationReport = {
    results: [],
    elementsChecked: 0,
    validCount: 0,
    invalidCount: 0,
    missingTargets: [],
    shadowBoundaryCrossings: [],
  };

  const selector: string = ARIA_ID_REFERENCE_ATTRIBUTES.map(
    (
      attr:
        | "aria-activedescendant"
        | "aria-controls"
        | "aria-describedby"
        | "aria-details"
        | "aria-errormessage"
        | "aria-flowto"
        | "aria-labelledby"
        | "aria-owns",
    ): string => `[${attr}]`,
  ).join(", ");

  const elements: Array<Element> = includeShadowDOM
    ? querySelectorAllWithShadow(selector, root)
    : Array.from(
        (root instanceof Document ? root : root).querySelectorAll(selector),
      );

  const isOuterPass: boolean = activeRootIndexes === null;
  if (isOuterPass) {
    activeRootIndexes = new WeakMap<Document | ShadowRoot, ARIARootIndex>();
  }
  try {
    for (const element of elements) {
      report.elementsChecked++;
      const elementResults: Array<ARIAValidationResult> =
        validateElementARIAReferences(element);

      for (const result of elementResults) {
        report.results.push(result);

        if (result.isValid) {
          report.validCount++;
        } else {
          report.invalidCount++;
          report.missingTargets.push(result);
        }

        if (result.crossesShadowBoundary) {
          report.shadowBoundaryCrossings.push(result);
        }
      }
    }
  } finally {
    if (isOuterPass) activeRootIndexes = null;
  }

  return report;
};

export const validateAriaLabelledby = (
  element: Element,
): {
  isValid: boolean;
  text: string;
  missingIds: string[];
} => {
  const labelledby: string = element.getAttribute("aria-labelledby");

  if (!labelledby) {
    return { isValid: false, text: "", missingIds: [] };
  }

  const ids: Array<string> = labelledby
    .trim()
    .split(/\s+/)
    .filter((id: string): boolean => id.length > 0);
  const textParts: string[] = [];
  const missingIds: string[] = [];

  for (const id of ids) {
    const referencedElement: Element | null = findReachableElementById(
      id,
      element,
    );
    if (referencedElement) {
      const text: string = referencedElement.textContent?.trim() || "";
      if (text) {
        textParts.push(text);
      }
    } else {
      missingIds.push(id);
    }
  }

  return {
    isValid: missingIds.length === 0 && textParts.length > 0,
    text: textParts.join(" "),
    missingIds,
  };
};

export const validateAriaDescribedby = (
  element: Element,
): {
  isValid: boolean;
  text: string;
  missingIds: string[];
} => {
  const describedby: string = element.getAttribute("aria-describedby");

  if (!describedby) {
    return { isValid: false, text: "", missingIds: [] };
  }

  const ids: Array<string> = describedby
    .trim()
    .split(/\s+/)
    .filter((id: string): boolean => id.length > 0);
  const textParts: string[] = [];
  const missingIds: string[] = [];

  for (const id of ids) {
    const referencedElement: Element | null = findReachableElementById(
      id,
      element,
    );
    if (referencedElement) {
      const text: string = referencedElement.textContent?.trim() || "";
      if (text) {
        textParts.push(text);
      }
    } else {
      missingIds.push(id);
    }
  }

  return {
    isValid: missingIds.length === 0,
    text: textParts.join(" "),
    missingIds,
  };
};

export const repairARIAReference = (
  element: Element,
  attribute: (typeof ARIA_ID_REFERENCE_ATTRIBUTES)[number],
): string | null => {
  const validation: ARIAValidationResult = validateARIAReference(
    element,
    attribute,
  );

  if (validation.isValid) {
    return element.getAttribute(attribute);
  }

  if (validation.foundIds.length === 0) {
    element.removeAttribute(attribute);
    return null;
  }

  const repairedValue: string = validation.foundIds.join(" ");
  element.setAttribute(attribute, repairedValue);
  return repairedValue;
};

export const repairElementARIAReferences = (element: Element): string[] => {
  const repairedAttributes: string[] = [];

  for (const attr of ARIA_ID_REFERENCE_ATTRIBUTES) {
    if (element.hasAttribute(attr)) {
      const originalValue: string = element.getAttribute(attr);
      const repairedValue: string = repairARIAReference(element, attr);

      if (repairedValue !== originalValue) {
        repairedAttributes.push(attr);
      }
    }
  }

  return repairedAttributes;
};

export const findUnknownARIAAttributes = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
): UnknownARIAAttribute[] => {
  const elements: Array<Element> = includeShadowDOM
    ? querySelectorAllWithShadow("*", root)
    : Array.from(root.querySelectorAll("*"));
  const unknown: UnknownARIAAttribute[] = [];

  for (const element of elements) {
    for (const name of element.getAttributeNames()) {
      if (name.startsWith("aria-") && !ARIA_ATTRIBUTES.has(name)) {
        unknown.push({ element, attribute: name });
      }
    }
  }

  return unknown;
};
