import { querySelectorAllWithShadow } from "../core/shadow-dom";

import {
  checkViewportZoom,
  embeddedVideoFindings,
  labelTextFindings,
  languageFindings,
} from "./aa";
import { cleanText, computeAccessibleName, getAccessibleName } from "./accname";
import {
  describeElementTag,
  type Finding,
  tagOf,
  toCheckResult,
} from "./findings";
import { keyboardFindings } from "./interaction";
import type { KeyboardCheckResult } from "./keyboard";
import {
  computeElementRendered,
  getComposedParent,
  isHiddenFromAssistiveTechnology,
} from "./visibility";

export type StructureCheckResult = KeyboardCheckResult;

const LANGUAGE_TAG: RegExp = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

const GENERIC_LINK_TEXTS: ReadonlySet<string> = new Set<string>([
  "click here",
  "here",
  "more",
  "read more",
  "learn more",
  "details",
  "link",
  "continue",
  "כאן",
  "לחץ כאן",
  "לחצו כאן",
  "עוד",
  "קרא עוד",
  "קראו עוד",
  "למידע נוסף",
  "לפרטים",
  "לפרטים נוספים",
  "להמשך",
  "המשך",
]);

const LINK_CONTEXT_SELECTOR =
  "p, li, td, th, dd, dt, figcaption, blockquote, h1, h2, h3, h4, h5, h6" as const;

const LABELLED_FIELD_SELECTOR =
  'select, textarea, input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"])' as const;

const PAUSE_CONTROL: RegExp = /pause|stop|play|עצור|השהה|הפסק|הפעל/i;

const AUTOPLAY_CAROUSEL_SELECTOR =
  '[data-bs-ride="carousel"], [data-ride="carousel"], [data-autoplay="true"], [data-autoplay="1"], [data-slick*="\\"autoplay\\":true"]' as const;

const KNOWN_ROLES: ReadonlySet<string> = new Set<string>(
  "alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox comment complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img image insertion link list listbox listitem log main mark marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong subscript suggestion superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem".split(
    " ",
  ),
);

const isExposed = (element: Element): boolean =>
  !isHiddenFromAssistiveTechnology(element);

const describe: (element: Element) => string = describeElementTag;

export const checkPageTitle = (owner: Document): Finding[] =>
  cleanText(owner.title) !== ""
    ? []
    : [
        {
          element: owner.documentElement,
          guideline: "2.4.2",
          criterion: "Page Titled",
          severity: "Critical",
          message: "Page has no title",
          recommendation:
            "Add a <title> in the head that names the page and the site.",
        },
      ];

export const checkPageLanguage = (owner: Document): Finding[] => {
  const lang: string = cleanText(owner.documentElement.getAttribute("lang"));
  if (LANGUAGE_TAG.test(lang)) return [];
  return [
    {
      element: owner.documentElement,
      guideline: "3.1.1",
      criterion: "Language of Page",
      severity: "Critical",
      message: lang
        ? `Page language "${lang}" is not a valid language tag`
        : "Page has no lang attribute on the html element",
      recommendation:
        'Set the page language on the html element, for example lang="he" or lang="en", so a screen reader uses the right voice.',
    },
  ];
};

export const checkTimedRefresh = (owner: Document): Finding[] =>
  Array.from(owner.querySelectorAll('meta[http-equiv="refresh" i]'))
    .filter(
      (meta: Element): boolean =>
        parseFloat(meta.getAttribute("content") ?? "0") > 0,
    )
    .map((meta: Element): Finding => ({
      element: meta,
      guideline: "2.2.1",
      criterion: "Timing Adjustable",
      severity: "Moderate",
      message: "Page refreshes or redirects itself after a time limit",
      recommendation:
        "Remove the timed meta refresh, or let the user turn it off or extend it.",
    }));

export const checkBypassBlocks = (owner: Document): Finding[] => {
  const hasLandmark: boolean =
    owner.querySelector("main, [role='main']") !== null;
  const hasHeading: boolean =
    owner.querySelector("h1, h2, h3, h4, h5, h6, [role='heading']") !== null;
  const hasSkipLink: boolean = Array.from(
    owner.querySelectorAll("a[href^='#']"),
  )
    .slice(0, 5)
    .some((link: Element): boolean => {
      const id: string = (link.getAttribute("href") ?? "").slice(1);
      return id !== "" && owner.getElementById(id) !== null;
    });
  if (hasLandmark || hasHeading || hasSkipLink) return [];
  return [
    {
      element: owner.documentElement,
      guideline: "2.4.1",
      criterion: "Bypass Blocks",
      severity: "Moderate",
      message:
        "Page has no skip link, main landmark or headings to jump past repeated content",
      recommendation:
        "Add a skip link as the first focusable element, wrap the main content in <main>, or structure the page with headings.",
    },
  ];
};

export const checkDuplicateIds = (elements: Element[]): Finding[] => {
  const groups: Map<Node, Map<string, Element[]>> = new Map<
    Node,
    Map<string, Element[]>
  >();
  for (const element of elements) {
    const id: string | null = element.getAttribute("id");
    if (!id) continue;
    const root: Node = element.getRootNode();
    const ids: Map<string, Element[]> =
      groups.get(root) ?? new Map<string, Element[]>();
    groups.set(root, ids);
    ids.set(id, [...(ids.get(id) ?? []), element]);
  }
  const findings: Finding[] = [];
  for (const ids of groups.values()) {
    for (const [id, sharing] of ids) {
      if (sharing.length < 2) continue;
      findings.push({
        element: sharing[0],
        relatedElements: sharing.slice(1),
        guideline: "4.1.1",
        criterion: "Parsing",
        severity: "Moderate",
        message: `Duplicate id="${id}" on ${sharing.length} elements`,
        recommendation:
          "Give every element a unique id. Labels, ARIA references and in-page links reach only the first element with a duplicated id.",
      });
    }
  }
  return findings;
};

const headingFindings = (element: Element): Finding[] => {
  const isHeading: boolean =
    /^h[1-6]$/.test(tagOf(element)) ||
    element.getAttribute("role") === "heading";
  if (!isHeading || getAccessibleName(element) !== "") return [];
  return [
    {
      element,
      guideline: "1.3.1",
      criterion: "Info and Relationships",
      severity: "Moderate",
      message: `Heading ${describe(element)} is empty`,
      recommendation:
        "Give the heading text, or remove the heading element if it is only used for spacing.",
    },
  ];
};

const tableFindings = (element: Element): Finding[] => {
  if (tagOf(element) !== "table") return [];
  const role: string | null = element.getAttribute("role");
  if (role === "presentation" || role === "none") return [];
  const table: HTMLTableElement = element as HTMLTableElement;
  const rows: number = table.rows?.length ?? 0;
  const columns: number = table.rows?.[0]?.cells.length ?? 0;
  if (rows < 2 || columns < 2) return [];
  if (
    element.querySelector(
      "th, [scope], [headers], [role='columnheader'], [role='rowheader']",
    )
  ) {
    return [];
  }
  return [
    {
      element,
      guideline: "1.3.1",
      criterion: "Info and Relationships",
      severity: "Moderate",
      message: "Data table has no header cells",
      recommendation:
        'Mark the header cells with <th scope="col"> or <th scope="row">. For a table used only for layout, add role="presentation".',
    },
  ];
};

const listFindings = (element: Element): Finding[] => {
  if (tagOf(element) !== "li") return [];
  const parent: Element | null = getComposedParent(element);
  const parentRole: string = parent?.getAttribute("role") ?? "";
  const isInList: boolean =
    parent !== null &&
    (["ul", "ol", "menu"].includes(tagOf(parent)) ||
      [
        "list",
        "menu",
        "menubar",
        "tablist",
        "listbox",
        "tree",
        "group",
      ].includes(parentRole));
  if (isInList || element.hasAttribute("role")) return [];
  return [
    {
      element,
      guideline: "1.3.1",
      criterion: "Info and Relationships",
      severity: "Moderate",
      message: "List item is not inside a list",
      recommendation: "Put the <li> directly inside a <ul> or <ol>.",
    },
  ];
};

const roleFindings = (element: Element): Finding[] => {
  const role: string = cleanText(element.getAttribute("role")).toLowerCase();
  if (!role) return [];
  const isKnown: boolean = role
    .split(" ")
    .some(
      (token: string): boolean =>
        KNOWN_ROLES.has(token) || token.startsWith("doc-"),
    );
  if (isKnown) return [];
  return [
    {
      element,
      guideline: "4.1.2",
      criterion: "Name, Role, Value",
      severity: "Moderate",
      message: `role="${role}" is not a WAI-ARIA role`,
      recommendation:
        "Use a role defined by WAI-ARIA, or remove the attribute so the element keeps its native role.",
    },
  ];
};

const frameFindings = (element: Element): Finding[] => {
  if (tagOf(element) !== "iframe" || getAccessibleName(element) !== "")
    return [];
  return [
    {
      element,
      guideline: "4.1.2",
      criterion: "Name, Role, Value",
      severity: "Moderate",
      message: "Frame <iframe> has no accessible name",
      recommendation:
        "Add a title attribute that says what the frame contains.",
    },
  ];
};

const HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6, [role='heading']" as const;
const LINK_CONTEXT_DEPTH = 5 as const;
const DOCUMENT_POSITION_PRECEDING = 2 as const;

const hasLinkContext = (element: Element): boolean => {
  const block: Element | null = element.closest(LINK_CONTEXT_SELECTOR);
  if (
    block &&
    cleanText(block.textContent) !== cleanText(element.textContent)
  ) {
    return true;
  }
  let ancestor: Element | null = element.parentElement;
  for (
    let depth: number = 0;
    ancestor &&
    depth < LINK_CONTEXT_DEPTH &&
    !["body", "main"].includes(tagOf(ancestor));
    depth++
  ) {
    const heading: Element | null = ancestor.querySelector(HEADING_SELECTOR);
    if (
      heading &&
      (element.compareDocumentPosition(heading) &
        DOCUMENT_POSITION_PRECEDING) !==
        0
    ) {
      return true;
    }
    ancestor = ancestor.parentElement;
  }
  return false;
};

const linkFindings = (element: Element): Finding[] => {
  if (tagOf(element) !== "a" || !element.hasAttribute("href")) return [];
  const name: string = getAccessibleName(element);
  if (
    !GENERIC_LINK_TEXTS.has(
      name
        .toLowerCase()
        .replace(/[.…»›>]+$/, "")
        .trim(),
    )
  ) {
    return [];
  }
  if (hasLinkContext(element)) return [];
  return [
    {
      element,
      guideline: "2.4.4",
      criterion: "Link Purpose (In Context)",
      severity: "Moderate",
      message: `Link text "${name}" does not say where the link goes`,
      recommendation:
        "Write link text that describes the destination, or add an aria-label that does, for example 'Read more about volunteering'.",
    },
  ];
};

const labelFindings = (element: Element): Finding[] => {
  if (!element.matches(LABELLED_FIELD_SELECTOR)) return [];
  const source: string = computeAccessibleName(element).source;
  if (source !== "placeholder" && source !== "title") return [];
  return [
    {
      element,
      guideline: "3.3.2",
      criterion: "Labels or Instructions",
      severity: "Moderate",
      message: `Form field <${tagOf(element)}> is labelled only by its ${source}`,
      recommendation:
        "Add a visible <label> for the field. A placeholder disappears when the user types and a title is shown only on mouse hover.",
    },
  ];
};

const mediaFindings = (element: Element): Finding[] => {
  const tag: string = tagOf(element);
  const findings: Finding[] = [];
  if (tag === "marquee" || tag === "blink") {
    findings.push({
      element,
      guideline: "2.2.2",
      criterion: "Pause, Stop, Hide",
      severity: "Critical",
      message: `<${tag}> content moves and cannot be paused`,
      recommendation: "Replace the element with static content.",
    });
  }
  if (tag !== "video" && tag !== "audio") return findings;
  const media: Partial<HTMLMediaElement> = element as Partial<HTMLMediaElement>;
  const autoplays: boolean = element.hasAttribute("autoplay");
  const hasControls: boolean = element.hasAttribute("controls");
  const isMuted: boolean =
    element.hasAttribute("muted") || media.muted === true;
  if (autoplays && !hasControls && !isMuted) {
    findings.push({
      element,
      guideline: "1.4.2",
      criterion: "Audio Control",
      severity: "Critical",
      message: `<${tag}> plays sound automatically and has no controls`,
      recommendation:
        "Remove autoplay, or add the controls attribute so the user can pause or mute it.",
    });
  }
  if (tag === "video" && autoplays && !hasControls) {
    findings.push({
      element,
      guideline: "2.2.2",
      criterion: "Pause, Stop, Hide",
      severity: "Moderate",
      message: "<video> plays automatically and has no controls",
      recommendation:
        "Add the controls attribute or a pause button, unless the video stops by itself within 5 seconds.",
    });
  }
  if (
    tag === "video" &&
    !isMuted &&
    !element.querySelector("track[kind='captions'], track[kind='subtitles']")
  ) {
    findings.push({
      element,
      guideline: "1.2.2",
      criterion: "Captions (Prerecorded)",
      severity: "Moderate",
      message: "<video> has no captions track",
      recommendation:
        'Add <track kind="captions"> with the spoken content, unless the video has no sound or the captions are burned into the picture.',
    });
  }
  return findings;
};

const isBackgroundAudio = (element: Element): boolean =>
  tagOf(element) === "audio" && !element.hasAttribute("controls");

const carouselFindings = (element: Element): Finding[] => {
  if (!element.matches(AUTOPLAY_CAROUSEL_SELECTOR)) return [];
  const hasPauseControl: boolean = Array.from(
    element.querySelectorAll("button, a[href], [role='button']"),
  ).some((control: Element): boolean =>
    PAUSE_CONTROL.test(
      `${getAccessibleName(control)} ${control.getAttribute("class") ?? ""}`,
    ),
  );
  if (hasPauseControl) return [];
  return [
    {
      element,
      guideline: "2.2.2",
      criterion: "Pause, Stop, Hide",
      severity: "Moderate",
      message: "Carousel advances automatically and has no pause control",
      recommendation:
        "Add a pause button to the carousel, or turn off automatic sliding.",
    },
  ];
};

const ELEMENT_CHECKS: ReadonlyArray<(element: Element) => Finding[]> = [
  headingFindings,
  tableFindings,
  listFindings,
  roleFindings,
  frameFindings,
  linkFindings,
  labelFindings,
  keyboardFindings,
  mediaFindings,
  carouselFindings,
  embeddedVideoFindings,
  labelTextFindings,
  languageFindings,
];

export const runStructureChecks = (
  root: Element | Document = document,
  includeShadowDOM: boolean = true,
  checksPage: boolean = true,
): StructureCheckResult[] => {
  const elements: Element[] = includeShadowDOM
    ? querySelectorAllWithShadow("*", root)
    : Array.from(root.querySelectorAll("*"));
  const findings: Finding[] = [];
  const owner: Document | null =
    checksPage && root instanceof Document ? root : null;
  if (owner?.documentElement) {
    findings.push(
      ...checkPageTitle(owner),
      ...checkPageLanguage(owner),
      ...checkTimedRefresh(owner),
      ...checkBypassBlocks(owner),
      ...checkViewportZoom(owner),
    );
  }
  findings.push(...checkDuplicateIds(elements));
  for (const element of elements) {
    if (
      !element.closest("body") &&
      !(element.getRootNode() instanceof ShadowRoot)
    ) {
      continue;
    }
    if (isBackgroundAudio(element)) {
      findings.push(...mediaFindings(element));
      continue;
    }
    if (!computeElementRendered(element) || !isExposed(element)) continue;
    for (const check of ELEMENT_CHECKS) findings.push(...check(element));
  }
  return findings.map(toCheckResult);
};
