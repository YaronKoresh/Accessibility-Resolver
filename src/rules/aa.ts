import { cleanText, getAccessibleName } from "./accname";
import { type Finding, tagOf } from "./findings";
import { getComposedParent } from "./visibility";

const MIN_ZOOM_SCALE = 2 as const;
const MIN_FOREIGN_LETTERS = 40 as const;
const FOREIGN_SHARE = 0.9 as const;
const LANGUAGE_TAG: RegExp = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

const VIDEO_HOSTS: RegExp =
  /(?:youtube(?:-nocookie)?\.com\/embed|player\.vimeo\.com\/video|dailymotion\.com\/embed|facebook\.com\/plugins\/video|wistia\.(?:com|net)\/embed)/i;

const LANGUAGE_EXEMPT_TAGS: ReadonlySet<string> = new Set<string>([
  "html",
  "script",
  "style",
  "noscript",
  "template",
  "textarea",
  "code",
  "pre",
  "kbd",
  "samp",
]);

type Script = "latin" | "hebrew" | "arabic" | "cyrillic" | "greek" | "cjk";

const SCRIPT_PATTERNS: ReadonlyArray<[Script, RegExp]> = [
  ["latin", /[A-Za-z\u00C0-\u024F]/g],
  ["hebrew", /[\u0590-\u05FF]/g],
  ["arabic", /[\u0600-\u06FF]/g],
  ["cyrillic", /[\u0400-\u04FF]/g],
  ["greek", /[\u0370-\u03FF]/g],
  ["cjk", /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g],
];

const LANGUAGE_SCRIPTS: Readonly<Record<string, Script>> = {
  he: "hebrew",
  iw: "hebrew",
  yi: "hebrew",
  ar: "arabic",
  fa: "arabic",
  ur: "arabic",
  ru: "cyrillic",
  uk: "cyrillic",
  bg: "cyrillic",
  sr: "cyrillic",
  el: "greek",
  zh: "cjk",
  ja: "cjk",
  ko: "cjk",
};

const parseViewport = (content: string): Record<string, string> => {
  const settings: Record<string, string> = {};
  for (const part of content.split(/[,;]/)) {
    const [key, value]: string[] = part.split("=");
    if (key && value) settings[key.trim().toLowerCase()] = value.trim();
  }
  return settings;
};

export const checkViewportZoom = (owner: Document): Finding[] => {
  const meta: Element | null = owner.querySelector('meta[name="viewport" i]');
  if (!meta) return [];
  const settings: Record<string, string> = parseViewport(
    meta.getAttribute("content") ?? "",
  );
  const scalable: string = (settings["user-scalable"] ?? "").toLowerCase();
  const maximum: number = parseFloat(settings["maximum-scale"] ?? "");
  const blocksZoom: boolean =
    scalable === "no" ||
    scalable === "0" ||
    (!Number.isNaN(maximum) && maximum < MIN_ZOOM_SCALE);
  if (!blocksZoom) return [];
  return [
    {
      element: meta,
      guideline: "1.4.4",
      criterion: "Resize Text",
      level: "AA",
      severity: "Critical",
      message: "The viewport meta tag stops the user from zooming to 200%",
      recommendation:
        "Remove user-scalable=no and any maximum-scale below 2 from the viewport meta tag.",
    },
  ];
};

export const labelTextFindings = (element: Element): Finding[] => {
  const tag: string = tagOf(element);
  if (tag !== "label" && tag !== "legend") return [];
  if (getAccessibleName(element) !== "") return [];
  return [
    {
      element,
      guideline: "2.4.6",
      criterion: "Headings and Labels",
      level: "AA",
      severity: "Moderate",
      message: `<${tag}> is empty`,
      recommendation:
        "Write text that describes the field or the group, or remove the empty element.",
    },
  ];
};

const scriptOfLanguage = (lang: string): Script =>
  LANGUAGE_SCRIPTS[lang.toLowerCase().split("-")[0]] ?? "latin";

const inheritedLanguage = (element: Element): string => {
  let node: Element | null = element;
  while (node) {
    const lang: string = cleanText(node.getAttribute("lang"));
    if (lang) return lang;
    node = getComposedParent(node);
  }
  return "";
};

const ownTextOf = (element: Element): string =>
  Array.from(element.childNodes)
    .filter((node: ChildNode): boolean => node.nodeType === 3)
    .map((node: ChildNode): string => node.textContent ?? "")
    .join(" ");

const dominantScript = (text: string): [Script, number, number] | null => {
  let total: number = 0;
  let best: [Script, number] | null = null;
  for (const [script, pattern] of SCRIPT_PATTERNS) {
    const count: number = (text.match(pattern) ?? []).length;
    total += count;
    if (!best || count > best[1]) best = [script, count];
  }
  return best ? [best[0], best[1], total] : null;
};

export const languageFindings = (element: Element): Finding[] => {
  const tag: string = tagOf(element);
  if (LANGUAGE_EXEMPT_TAGS.has(tag)) return [];
  const declared: string | null = element.getAttribute("lang");
  if (declared !== null && !LANGUAGE_TAG.test(cleanText(declared))) {
    return [
      {
        element,
        guideline: "3.1.2",
        criterion: "Language of Parts",
        level: "AA",
        severity: "Moderate",
        message: `lang="${declared}" is not a valid language tag`,
        recommendation:
          'Use a valid language tag such as lang="en" or lang="he".',
      },
    ];
  }
  const language: string = inheritedLanguage(element);
  if (!language) return [];
  const measured: [Script, number, number] | null = dominantScript(
    ownTextOf(element),
  );
  if (!measured) return [];
  const [script, count, total]: [Script, number, number] = measured;
  if (
    count < MIN_FOREIGN_LETTERS ||
    count / total < FOREIGN_SHARE ||
    script === scriptOfLanguage(language)
  ) {
    return [];
  }
  return [
    {
      element,
      guideline: "3.1.2",
      criterion: "Language of Parts",
      level: "AA",
      severity: "Minor",
      message: `Text is written in ${script} script but is marked as lang="${language}"`,
      recommendation:
        "Add a lang attribute with the language of this passage, so a screen reader switches to the right voice.",
    },
  ];
};

export const embeddedVideoFindings = (element: Element): Finding[] => {
  if (tagOf(element) !== "iframe") return [];
  const source: string =
    element.getAttribute("src") ?? element.getAttribute("data-src") ?? "";
  if (!VIDEO_HOSTS.test(source) || /[?&]cc_load_policy=1\b/.test(source)) {
    return [];
  }
  return [
    {
      element,
      guideline: "1.2.2",
      criterion: "Captions (Prerecorded)",
      severity: "Info",
      message: "Embedded video: its captions cannot be checked from the page",
      recommendation:
        "Open the video and check that it has captions for all spoken content. For YouTube, cc_load_policy=1 in the embed address turns them on by default.",
    },
  ];
};
