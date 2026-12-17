import { getAccessibleName } from "./accname";
import { type Finding, toCheckResult } from "./findings";
import type { KeyboardCheckResult } from "./keyboard";
import { computeElementRendered } from "./visibility";

const MOVING_REGION_SELECTOR =
  '[aria-roledescription="carousel" i], [class*="carousel" i], [class*="slider" i], [class*="swiper" i], [class*="slick" i], [class*="marquee" i], [class*="ticker" i], [class*="slideshow" i]' as const;

const PAUSE_CONTROL: RegExp = /pause|stop|play|עצור|השהה|הפסק|הפעל/i;
const CLIPPING_OVERFLOW: RegExp = /hidden|clip/;
const SAMPLED_DESCENDANTS = 12 as const;
const MIN_MOTION_SPAN_MS = 5000 as const;
const MIN_REGION_WIDTH_PX = 200 as const;
const MIN_REGION_HEIGHT_PX = 40 as const;
const OVERFLOW_FACTOR = 1.5 as const;
const MAX_REGIONS = 30 as const;
const DEFAULT_SAMPLE_INTERVAL_MS = 1000 as const;
const DEFAULT_MAX_SAMPLES = 30 as const;
const INTERACTION_EVENTS: ReadonlyArray<string> = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "scroll",
];

interface RegionState {
  signature: string;

  firstChangeAt: number | null;

  lastChangeAt: number;

  isAnnounced: boolean;
}

export interface MotionTrackerOptions {
  onMotion?: () => void;

  now?: () => number;

  sampleIntervalMs?: number;

  maxSamples?: number;
}

export interface MotionTracker {
  check: (root: Element | Document) => KeyboardCheckResult[];

  sample: () => void;

  dispose: () => void;
}

const readSignature = (region: Element): string => {
  const origin: DOMRect = region.getBoundingClientRect();
  return Array.from(region.querySelectorAll("*"))
    .slice(0, SAMPLED_DESCENDANTS)
    .map((element: Element): string => {
      const rect: DOMRect = element.getBoundingClientRect();
      return `${Math.round(rect.left - origin.left)},${Math.round(rect.top - origin.top)},${element.getAttribute("class") ?? ""}`;
    })
    .join(";");
};

const hasPauseControl = (region: Element): boolean =>
  Array.from(
    (region.parentElement ?? region).querySelectorAll(
      "button, a[href], [role='button']",
    ),
  ).some((control: Element): boolean =>
    PAUSE_CONTROL.test(
      `${getAccessibleName(control)} ${control.getAttribute("class") ?? ""}`,
    ),
  );

const clipsWiderContent = (element: Element): boolean => {
  if (element.childElementCount === 0) return false;
  const overflowsX: boolean =
    element.scrollWidth > element.clientWidth * OVERFLOW_FACTOR;
  const overflowsY: boolean =
    element.scrollHeight > element.clientHeight * OVERFLOW_FACTOR;
  if (!overflowsX && !overflowsY) return false;
  const rect: DOMRect = element.getBoundingClientRect();
  if (rect.width < MIN_REGION_WIDTH_PX || rect.height < MIN_REGION_HEIGHT_PX) {
    return false;
  }
  const style: CSSStyleDeclaration = window.getComputedStyle(element);
  return (
    (overflowsX && CLIPPING_OVERFLOW.test(style.overflowX)) ||
    (overflowsY && CLIPPING_OVERFLOW.test(style.overflowY))
  );
};

const isMoving = (state: RegionState): boolean =>
  state.firstChangeAt !== null &&
  state.lastChangeAt - state.firstChangeAt >= MIN_MOTION_SPAN_MS;

const describeMotion = (region: Element): Finding => ({
  element: region,
  guideline: "2.2.2",
  criterion: "Pause, Stop, Hide",
  severity: "Moderate",
  message:
    "Content keeps moving by itself for more than 5 seconds and has no pause control",
  recommendation:
    "Add a pause button next to the moving content, or turn off automatic movement.",
});

export const createMotionTracker = (
  options: MotionTrackerOptions = {},
): MotionTracker => {
  const now: () => number = options.now ?? ((): number => Date.now());
  const sampleIntervalMs: number =
    options.sampleIntervalMs ?? DEFAULT_SAMPLE_INTERVAL_MS;
  const maxSamples: number = options.maxSamples ?? DEFAULT_MAX_SAMPLES;
  let states: Map<Element, RegionState> = new Map<Element, RegionState>();
  let examined: WeakMap<Element, boolean> = new WeakMap<Element, boolean>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let samplesLeft: number = 0;
  let hasInteracted: boolean = false;
  const onInteraction = (): void => {
    hasInteracted = true;
  };
  const canListen: boolean =
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function";
  if (canListen) {
    for (const type of INTERACTION_EVENTS) {
      window.addEventListener(type, onInteraction, {
        capture: true,
        passive: true,
      });
    }
  }

  const stopTimer = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };

  const observe = (region: Element): RegionState => {
    const signature: string = readSignature(region);
    const known: RegionState | undefined = states.get(region);
    const state: RegionState = known ?? {
      signature,
      firstChangeAt: null,
      lastChangeAt: 0,
      isAnnounced: false,
    };
    if (known && known.signature !== signature && !hasInteracted) {
      const time: number = now();
      state.firstChangeAt ??= time;
      state.lastChangeAt = time;
    }
    state.signature = signature;
    states.set(region, state);
    return state;
  };

  const sample = (): void => {
    let hasNews: boolean = false;
    for (const region of Array.from(states.keys())) {
      if (!region.isConnected) {
        states.delete(region);
        continue;
      }
      const state: RegionState = observe(region);
      if (isMoving(state) && !state.isAnnounced && !hasPauseControl(region)) {
        state.isAnnounced = true;
        hasNews = true;
      }
    }
    hasInteracted = false;
    samplesLeft -= 1;
    if (samplesLeft <= 0 || states.size === 0) stopTimer();
    if (hasNews) options.onMotion?.();
  };

  const isCandidate = (element: Element): boolean => {
    const known: boolean | undefined = examined.get(element);
    if (known !== undefined) return known;
    const result: boolean =
      element.matches(MOVING_REGION_SELECTOR) || clipsWiderContent(element);
    examined.set(element, result);
    return result;
  };

  const findRegions = (root: Element | Document): Element[] => {
    const regions: Element[] = [];
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (regions.length >= MAX_REGIONS) break;
      if (!isCandidate(element)) continue;
      if (regions.some((region: Element): boolean => region.contains(element)))
        continue;
      if (computeElementRendered(element)) regions.push(element);
    }
    return regions;
  };

  const check = (root: Element | Document): KeyboardCheckResult[] => {
    const findings: Finding[] = [];
    let hasNewRegion: boolean = false;
    for (const region of findRegions(root)) {
      hasNewRegion ||= !states.has(region);
      const state: RegionState = observe(region);
      if (!isMoving(state) || hasPauseControl(region)) continue;
      state.isAnnounced = true;
      findings.push(describeMotion(region));
    }
    hasInteracted = false;
    if (hasNewRegion && sampleIntervalMs > 0 && maxSamples > 0) {
      samplesLeft = maxSamples;
      timer ??= setInterval(sample, sampleIntervalMs);
    }
    return findings.map(toCheckResult);
  };

  const dispose = (): void => {
    stopTimer();
    states = new Map<Element, RegionState>();
    examined = new WeakMap<Element, boolean>();
    if (!canListen) return;
    for (const type of INTERACTION_EVENTS) {
      window.removeEventListener(type, onInteraction, { capture: true });
    }
  };

  return { check, sample, dispose };
};
