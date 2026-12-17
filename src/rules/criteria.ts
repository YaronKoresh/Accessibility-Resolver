export type WCAGVersion = "2.0" | "2.1" | "2.2";

export type ConformanceLevel = "A" | "AA" | "AAA";

export interface ConformanceTarget {
  version: WCAGVersion;

  level: ConformanceLevel;
}

export interface WCAGCriterion {
  id: string;

  name: string;

  level: ConformanceLevel;

  introducedIn: WCAGVersion;

  removedIn?: WCAGVersion;
}

const VERSION_ORDER: ReadonlyArray<WCAGVersion> = ["2.0", "2.1", "2.2"];

const LEVEL_ORDER: ReadonlyArray<ConformanceLevel> = ["A", "AA", "AAA"];

export const DEFAULT_CONFORMANCE_TARGET: Readonly<ConformanceTarget> = {
  version: "2.2",
  level: "AAA",
};

export const WCAG_CRITERIA: Readonly<Record<string, WCAGCriterion>> = {
  "1.1.1": {
    id: "1.1.1",
    name: "Non-text Content",
    level: "A",
    introducedIn: "2.0",
  },
  "1.2.2": {
    id: "1.2.2",
    name: "Captions (Prerecorded)",
    level: "A",
    introducedIn: "2.0",
  },
  "1.3.1": {
    id: "1.3.1",
    name: "Info and Relationships",
    level: "A",
    introducedIn: "2.0",
  },
  "1.4.2": {
    id: "1.4.2",
    name: "Audio Control",
    level: "A",
    introducedIn: "2.0",
  },
  "1.4.3": {
    id: "1.4.3",
    name: "Contrast (Minimum)",
    level: "AA",
    introducedIn: "2.0",
  },
  "1.4.4": {
    id: "1.4.4",
    name: "Resize Text",
    level: "AA",
    introducedIn: "2.0",
  },
  "2.1.1": {
    id: "2.1.1",
    name: "Keyboard",
    level: "A",
    introducedIn: "2.0",
  },
  "2.2.1": {
    id: "2.2.1",
    name: "Timing Adjustable",
    level: "A",
    introducedIn: "2.0",
  },
  "2.2.2": {
    id: "2.2.2",
    name: "Pause, Stop, Hide",
    level: "A",
    introducedIn: "2.0",
  },
  "2.4.1": {
    id: "2.4.1",
    name: "Bypass Blocks",
    level: "A",
    introducedIn: "2.0",
  },
  "2.4.2": {
    id: "2.4.2",
    name: "Page Titled",
    level: "A",
    introducedIn: "2.0",
  },
  "2.4.3": {
    id: "2.4.3",
    name: "Focus Order",
    level: "A",
    introducedIn: "2.0",
  },
  "2.4.4": {
    id: "2.4.4",
    name: "Link Purpose (In Context)",
    level: "A",
    introducedIn: "2.0",
  },
  "2.4.6": {
    id: "2.4.6",
    name: "Headings and Labels",
    level: "AA",
    introducedIn: "2.0",
  },
  "2.4.7": {
    id: "2.4.7",
    name: "Focus Visible",
    level: "AA",
    introducedIn: "2.0",
  },
  "2.4.13": {
    id: "2.4.13",
    name: "Focus Appearance",
    level: "AAA",
    introducedIn: "2.2",
  },
  "2.5.8": {
    id: "2.5.8",
    name: "Target Size (Minimum)",
    level: "AA",
    introducedIn: "2.2",
  },
  "3.1.1": {
    id: "3.1.1",
    name: "Language of Page",
    level: "A",
    introducedIn: "2.0",
  },
  "3.1.2": {
    id: "3.1.2",
    name: "Language of Parts",
    level: "AA",
    introducedIn: "2.0",
  },
  "3.3.2": {
    id: "3.3.2",
    name: "Labels or Instructions",
    level: "A",
    introducedIn: "2.0",
  },
  "4.1.1": {
    id: "4.1.1",
    name: "Parsing",
    level: "A",
    introducedIn: "2.0",
    removedIn: "2.2",
  },
  "4.1.2": {
    id: "4.1.2",
    name: "Name, Role, Value",
    level: "A",
    introducedIn: "2.0",
  },
};

export const getWCAGCriterion = (
  guideline: string | undefined,
): WCAGCriterion | undefined =>
  guideline !== undefined &&
  Object.prototype.hasOwnProperty.call(WCAG_CRITERIA, guideline)
    ? WCAG_CRITERIA[guideline]
    : undefined;

export const resolveConformanceTarget = (
  target: Partial<ConformanceTarget> | undefined,
): ConformanceTarget => {
  const version: WCAGVersion | undefined = target?.version;
  const level: ConformanceLevel | undefined = target?.level;
  return {
    version:
      version !== undefined && VERSION_ORDER.includes(version)
        ? version
        : DEFAULT_CONFORMANCE_TARGET.version,
    level:
      level !== undefined && LEVEL_ORDER.includes(level)
        ? level
        : DEFAULT_CONFORMANCE_TARGET.level,
  };
};

export const isWithinConformanceTarget = (
  guideline: string | undefined,
  target: ConformanceTarget,
): boolean => {
  const criterion: WCAGCriterion | undefined = getWCAGCriterion(guideline);
  if (!criterion) return true;
  if (
    criterion.removedIn &&
    VERSION_ORDER.indexOf(target.version) >=
      VERSION_ORDER.indexOf(criterion.removedIn)
  ) {
    return false;
  }
  return (
    VERSION_ORDER.indexOf(criterion.introducedIn) <=
      VERSION_ORDER.indexOf(target.version) &&
    LEVEL_ORDER.indexOf(criterion.level) <= LEVEL_ORDER.indexOf(target.level)
  );
};

export const describeConformanceTarget = (target: ConformanceTarget): string =>
  `WCAG ${target.version} ${target.level}`;

export const describeBeyondTarget = (
  guideline: string | undefined,
  target: ConformanceTarget,
): string => {
  const criterion: WCAGCriterion | undefined = getWCAGCriterion(guideline);
  if (!criterion) return "";
  return criterion.removedIn &&
    VERSION_ORDER.indexOf(target.version) >=
      VERSION_ORDER.indexOf(criterion.removedIn)
    ? `Not required for ${describeConformanceTarget(target)}: ${criterion.id} ${criterion.name} was removed in WCAG ${criterion.removedIn}.`
    : `Not required for ${describeConformanceTarget(target)}: ${criterion.id} ${criterion.name} is a level ${criterion.level} criterion introduced in WCAG ${criterion.introducedIn}.`;
};
