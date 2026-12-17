import { JSDOM } from "jsdom";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { getBackdrop } from "../src/rules/backdrop";
import { getWCAGCriterion } from "../src/rules/criteria";
import {
  getClickSignal,
  stopTrackingClickListeners,
  trackClickListeners,
} from "../src/rules/interaction";
import type { KeyboardCheckResult } from "../src/rules/keyboard";
import { createMotionTracker, type MotionTracker } from "../src/rules/motion";
import { runStructureChecks } from "../src/rules/structure";

import { mockFixedLayout } from "./layout_support";

let dom: JSDOM;

beforeAll((): void => {
  dom = new JSDOM("<!doctype html><html><head></head><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("MutationObserver", dom.window.MutationObserver);
  vi.stubGlobal("CSS", { escape: (value: string): string => value });
  vi.stubGlobal("Document", dom.window.Document);
  vi.stubGlobal("ShadowRoot", dom.window.ShadowRoot);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubGlobal("Element", dom.window.Element);
  vi.stubGlobal("Node", dom.window.Node);
});

afterAll((): void => {
  vi.unstubAllGlobals();
});

beforeEach((): void => {
  document.head.innerHTML = "<title>Shop - Home</title>";
  document.documentElement.setAttribute("lang", "en");
  document.body.innerHTML = "";
  mockFixedLayout(40);
});

afterEach((): void => {
  stopTrackingClickListeners();
  vi.restoreAllMocks();
});

const run = (html: string): string[] => {
  document.body.innerHTML = `<main><h1>Page</h1>${html}</main>`;
  return runStructureChecks(document).map(
    (result: KeyboardCheckResult): string =>
      `${result.wcagGuideline} ${result.wcagLevel} ${result.severity} ${result.message}`,
  );
};

const HEBREW_SENTENCE =
  "זהו משפט ארוך בעברית שנועד לבדוק את זיהוי השפה של קטע טקסט בתוך דף" as const;

describe("level AA checks", (): void => {
  it("registers the criteria as WCAG 2.0 AA", (): void => {
    ["1.4.4", "2.4.6", "3.1.2"].forEach((id: string): void => {
      expect(getWCAGCriterion(id)?.level).toBe("AA");
      expect(getWCAGCriterion(id)?.introducedIn).toBe("2.0");
    });
  });

  it.each([
    "width=device-width, user-scalable=no",
    "width=device-width, user-scalable=0",
    "width=device-width, maximum-scale=1.0",
  ])("reports a viewport that blocks zoom: %s", (content: string): void => {
    document.head.innerHTML = `<title>T</title><meta name="viewport" content="${content}">`;
    expect(run("")).toEqual([
      "1.4.4 AA Critical The viewport meta tag stops the user from zooming to 200%",
    ]);
  });

  it("passes a viewport that allows zoom", (): void => {
    document.head.innerHTML =
      '<title>T</title><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5">';
    expect(run("")).toEqual([]);
  });

  it("reports empty labels and legends", (): void => {
    expect(
      run("<label for='a'></label><input id='a' aria-label='Name'>"),
    ).toEqual(["2.4.6 AA Moderate <label> is empty"]);
    expect(
      run("<fieldset><legend> </legend><input aria-label='A'></fieldset>"),
    ).toEqual(["2.4.6 AA Moderate <legend> is empty"]);
  });

  it("reports an invalid lang and a passage in another script", (): void => {
    expect(run("<p lang='english!'>Hello</p>")).toEqual([
      '3.1.2 AA Moderate lang="english!" is not a valid language tag',
    ]);
    expect(run(`<p>${HEBREW_SENTENCE}</p>`)).toEqual([
      '3.1.2 AA Minor Text is written in hebrew script but is marked as lang="en"',
    ]);
  });

  it("accepts a marked passage, short foreign words and code", (): void => {
    expect(run(`<p lang='he'>${HEBREW_SENTENCE}</p>`)).toEqual([]);
    expect(run("<p>Our partner is אנוש</p>")).toEqual([]);
    expect(run(`<pre>${HEBREW_SENTENCE}</pre>`)).toEqual([]);
    expect(run(`<noscript>${HEBREW_SENTENCE}</noscript>`)).toEqual([]);
  });
});

describe("embedded video", (): void => {
  it("asks for a manual captions check", (): void => {
    expect(
      run(
        "<iframe title='Film' src='https://www.youtube.com/embed/abc'></iframe>",
      ),
    ).toEqual([
      "1.2.2 A Info Embedded video: its captions cannot be checked from the page",
    ]);
  });

  it("accepts captions that are on by default and other frames", (): void => {
    expect(
      run(
        "<iframe title='Film' src='https://www.youtube.com/embed/abc?cc_load_policy=1'></iframe>",
      ),
    ).toEqual([]);
    expect(
      run("<iframe title='Map' src='https://maps.example.com/'></iframe>"),
    ).toEqual([]);
  });
});

describe("clickable elements the keyboard cannot reach", (): void => {
  const signalOf = (
    html: string,
    prepare?: (el: HTMLElement) => void,
  ): string | null => {
    document.body.innerHTML = html;
    const element: HTMLElement = document.getElementById("t")!;
    prepare?.(element);
    return getClickSignal(element);
  };

  it("sees a listener added after tracking started", (): void => {
    trackClickListeners();
    expect(
      signalOf("<div id='t'>Open</div>", (element: HTMLElement): void => {
        element.addEventListener("click", (): void => {
          void 0;
        });
      }),
    ).toBe("listener");
    expect(run("<p>Text</p>")).toEqual([]);
  });

  it("lets a page add a listener without naming the window", (): void => {
    trackClickListeners();
    const add: (type: string, listener: () => void) => void = (
      window as unknown as { EventTarget: typeof EventTarget }
    ).EventTarget.prototype.addEventListener;
    expect((): void => {
      add.call(undefined, "click", (): void => {
        void 0;
      });
    }).not.toThrow();
  });

  it("accepts a clickable slot or shadow host that holds a button", (): void => {
    document.body.innerHTML =
      "<main><h1>Page</h1><div id='menu'><button slot='toggle'>Open</button></div><div id='widget'></div></main>";
    const menu: ShadowRoot = document
      .getElementById("menu")!
      .attachShadow({ mode: "open" });
    menu.innerHTML = "<slot name='toggle' onclick='void 0'></slot>";
    const widget: HTMLElement = document.getElementById("widget")!;
    widget.attachShadow({ mode: "open" }).innerHTML = "<button>Go</button>";
    widget.setAttribute("onclick", "void 0");
    expect(
      runStructureChecks(document).filter(
        (result: KeyboardCheckResult): boolean =>
          !result.passed && result.wcagGuideline === "2.1.1",
      ),
    ).toEqual([]);
  });

  it("ignores the listeners React puts on its root container", (): void => {
    trackClickListeners();
    const listen = (element: HTMLElement): void => {
      element.addEventListener("click", (): void => {
        void 0;
      });
    };
    expect(
      signalOf("<div id='t'><p>App</p></div>", (element: HTMLElement): void => {
        (element as unknown as Record<string, boolean>)._reactListeningabc =
          true;
        listen(element);
      }),
    ).toBeNull();
    expect(signalOf("<div id='t'>Open</div>", listen)).toBe("listener");
  });

  it("skips a clickable element that has no box to click", (): void => {
    document.body.innerHTML =
      "<main><h1>Page</h1><span id='veil' onclick='void 0'></span><span id='icon' style='background-image:url(x.png)' onclick='void 0'></span></main>";
    document.getElementById("veil")!.getBoundingClientRect = (): DOMRect =>
      ({
        left: 0,
        top: 0,
        right: 300,
        bottom: 0,
        width: 300,
        height: 0,
      }) as DOMRect;
    expect(
      runStructureChecks(document)
        .filter(
          (result: KeyboardCheckResult): boolean =>
            !result.passed && result.wcagGuideline === "2.1.1",
        )
        .map((result: KeyboardCheckResult): string => result.element.id),
    ).toEqual(["icon"]);
  });

  it("skips a clickable surface that shows no content", (): void => {
    const reported = (html: string): number =>
      run(html).filter((line: string): boolean => line.startsWith("2.1.1"))
        .length;
    expect(reported("<div onclick='void 0'><div></div><div></div></div>")).toBe(
      0,
    );
    expect(reported("<div onclick='void 0'><span>Close</span></div>")).toBe(1);
    expect(reported("<div onclick='void 0'><img src='x.png'></div>")).toBe(1);
    expect(reported("<span onclick='void 0' aria-label='Close'></span>")).toBe(
      1,
    );
  });

  it("ignores an onclick property that does nothing", (): void => {
    expect(
      signalOf("<div id='t'>Text</div>", (element: HTMLElement): void => {
        element.onclick = new Function() as () => void;
      }),
    ).toBeNull();
    expect(
      signalOf("<div id='t'>Text</div>", (element: HTMLElement): void => {
        element.onclick = new Function("return () => {}")() as () => void;
      }),
    ).toBeNull();
  });

  it("sees an onclick property, jQuery, React and a pointer cursor", (): void => {
    expect(
      signalOf("<div id='t'>Open</div>", (element: HTMLElement): void => {
        element.onclick = (): void => {
          void 0;
        };
      }),
    ).toBe("onclick");
    (window as unknown as { jQuery?: object }).jQuery = {
      _data: (): object => ({ click: [{}] }),
    };
    expect(signalOf("<div id='t'>Open</div>")).toBe("jquery");
    delete (window as unknown as { jQuery?: object }).jQuery;
    expect(
      signalOf("<div id='t'>Open</div>", (element: HTMLElement): void => {
        (element as unknown as Record<string, object>).__reactProps$abc = {
          onClick: (): void => {
            void 0;
          },
        };
      }),
    ).toBe("framework");
    expect(signalOf("<div id='t' style='cursor:pointer'>Open</div>")).toBe(
      "cursor",
    );
    expect(signalOf("<div id='t'>Text</div>")).toBeNull();
  });

  it("sees a delegated jQuery handler and a click behaviour attribute", (): void => {
    stopTrackingClickListeners();
    (window as unknown as { jQuery?: object }).jQuery = {
      _data: (node: Node): object | undefined =>
        node === document.body
          ? { click: [{ selector: ".card" }, { selector: ":bad(" }] }
          : undefined,
    };
    expect(signalOf("<div id='t' class='card'>Open</div>")).toBe("delegated");
    stopTrackingClickListeners();
    expect(signalOf("<div id='t' class='other'>Text</div>")).toBeNull();
    delete (window as unknown as { jQuery?: object }).jQuery;
    stopTrackingClickListeners();
    expect(signalOf("<div id='t' data-bs-toggle='modal'>Open</div>")).toBe(
      "attribute",
    );
    expect(
      signalOf("<div id='t' data-action='click->menu#open'>Open</div>"),
    ).toBe("attribute");
    expect(signalOf("<div id='t' data-action='save'>Text</div>")).toBeNull();
  });

  it("reports a pointer cursor as a likely problem only", (): void => {
    expect(
      run(
        "<a style='cursor:pointer'><i style='background-image:url(x.png)'></i></a>",
      ),
    ).toEqual([
      "2.1.1 A Moderate <a> looks clickable (it shows a pointer cursor) but cannot be reached with the keyboard",
    ]);
    expect(run("<label style='cursor:pointer'>Name <input></label>")).toEqual(
      [],
    );
    expect(
      run("<div style='cursor:pointer'><span>inherits</span></div>"),
    ).toHaveLength(1);
  });
});

describe("content that moves by itself", (): void => {
  const moveSlides = (offset: { value: number }): void => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element): DOMRect {
        const left: number = this.classList.contains("slide")
          ? offset.value
          : 0;
        return {
          left,
          top: 0,
          right: left + 40,
          bottom: 40,
          width: 40,
          height: 40,
        } as DOMRect;
      },
    );
  };

  const CAROUSEL =
    "<div class='hero-carousel'><div class='slide'>A</div><div class='slide'>B</div></div>" as const;

  it("is reported once it kept changing for five seconds with no user action", (): void => {
    document.body.innerHTML = CAROUSEL;
    const offset: { value: number } = { value: 0 };
    const clock: { value: number } = { value: 0 };
    moveSlides(offset);
    const tracker: MotionTracker = createMotionTracker({
      now: (): number => clock.value,
      sampleIntervalMs: 0,
    });
    expect(tracker.check(document)).toEqual([]);
    offset.value = 100;
    clock.value = 1000;
    expect(tracker.check(document)).toEqual([]);
    offset.value = 200;
    clock.value = 3000;
    expect(tracker.check(document)).toEqual([]);
    offset.value = 300;
    clock.value = 6500;
    const results: KeyboardCheckResult[] = tracker.check(document);
    expect(results).toHaveLength(1);
    expect(results[0].wcagGuideline).toBe("2.2.2");
    tracker.dispose();
  });

  it("samples between scans and asks for a rescan when motion is found", (): void => {
    document.body.innerHTML = CAROUSEL;
    const offset: { value: number } = { value: 0 };
    const clock: { value: number } = { value: 0 };
    const onMotion: ReturnType<typeof vi.fn> = vi.fn();
    moveSlides(offset);
    const tracker: MotionTracker = createMotionTracker({
      now: (): number => clock.value,
      sampleIntervalMs: 0,
      onMotion,
    });
    tracker.check(document);
    for (const second of [1, 2, 3, 4, 5, 6]) {
      offset.value = second * 10;
      clock.value = second * 1000;
      tracker.sample();
    }
    expect(onMotion).toHaveBeenCalledTimes(1);
    expect(tracker.check(document)).toHaveLength(1);
    tracker.dispose();
  });

  it("ignores a short entrance animation", (): void => {
    document.body.innerHTML = CAROUSEL;
    const offset: { value: number } = { value: 0 };
    const clock: { value: number } = { value: 0 };
    moveSlides(offset);
    const tracker: MotionTracker = createMotionTracker({
      now: (): number => clock.value,
      sampleIntervalMs: 0,
    });
    tracker.check(document);
    for (const second of [1, 2]) {
      offset.value = second * 10;
      clock.value = second * 1000;
      tracker.sample();
    }
    clock.value = 20000;
    tracker.sample();
    expect(tracker.check(document)).toEqual([]);
    tracker.dispose();
  });

  it("finds a region by its clipped overflowing content, whatever its class", (): void => {
    document.body.innerHTML =
      "<div id='box' style='overflow:hidden'><div class='slide'>A</div><div class='slide'>B</div></div>";
    const box: HTMLElement = document.getElementById("box")!;
    Object.defineProperty(box, "scrollWidth", { value: 900 });
    Object.defineProperty(box, "clientWidth", { value: 300 });
    const offset: { value: number } = { value: 0 };
    const clock: { value: number } = { value: 0 };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element): DOMRect {
        const left: number = this.classList.contains("slide")
          ? offset.value
          : 0;
        return {
          left,
          top: 0,
          right: left + 300,
          bottom: 100,
          width: 300,
          height: 100,
        } as DOMRect;
      },
    );
    const tracker: MotionTracker = createMotionTracker({
      now: (): number => clock.value,
      sampleIntervalMs: 0,
    });
    tracker.check(document);
    offset.value = 300;
    clock.value = 1000;
    tracker.sample();
    offset.value = 600;
    clock.value = 7000;
    const results: KeyboardCheckResult[] = tracker.check(document);
    expect(results).toHaveLength(1);
    expect(results[0].element).toBe(box);
    tracker.dispose();
  });

  it("is not reported when the user moved it or it has a pause control", (): void => {
    document.body.innerHTML = CAROUSEL;
    const offset: { value: number } = { value: 0 };
    moveSlides(offset);
    const clock: { value: number } = { value: 0 };
    const tracker: MotionTracker = createMotionTracker({
      now: (): number => clock.value,
      sampleIntervalMs: 0,
    });
    tracker.check(document);
    for (const step of [100, 200, 300]) {
      window.dispatchEvent(new dom.window.Event("pointerdown"));
      offset.value = step;
      clock.value = step * 100;
      expect(tracker.check(document)).toEqual([]);
    }
    tracker.dispose();

    document.body.innerHTML = CAROUSEL.replace(
      "</div></div>",
      "</div><button class='owl-playpause'>Pause</button></div>",
    );
    const paused: MotionTracker = createMotionTracker({
      now: (): number => clock.value,
      sampleIntervalMs: 0,
    });
    for (const step of [0, 100, 200, 300]) {
      offset.value = step;
      clock.value = step * 100;
      expect(paused.check(document)).toEqual([]);
    }
    paused.dispose();
  });
});

describe("image element behind text", (): void => {
  it("becomes the backdrop when it covers the text and precedes it", (): void => {
    document.body.innerHTML =
      "<div id='hero' style='background:rgb(255, 255, 255)'><img id='photo' src='hero.jpg' alt=''>" +
      "<h2 id='t' style='color:rgb(255, 255, 255)'>Title</h2></div>";
    const backdrop: ReturnType<typeof getBackdrop> = getBackdrop(
      document.getElementById("t")!,
    );
    expect(backdrop.hasImage).toBe(true);
    expect(backdrop.source).toBe(document.getElementById("photo"));
    expect(backdrop.isImageMeasured).toBe(false);
  });

  it("is ignored when the text has its own opaque background", (): void => {
    document.body.innerHTML =
      "<div><img src='hero.jpg' alt=''><h2 id='t' style='background:rgb(0, 0, 0)'>Title</h2></div>";
    expect(getBackdrop(document.getElementById("t")!).hasImage).toBe(false);
  });

  it("is ignored when it comes after the text or does not cover it", (): void => {
    document.body.innerHTML =
      "<div><h2 id='t'>Title</h2><img src='hero.jpg' alt=''></div>";
    expect(getBackdrop(document.getElementById("t")!).hasImage).toBe(false);
    document.body.innerHTML =
      "<div><img id='far' src='hero.jpg' alt=''><h2 id='t'>Title</h2></div>";
    document.getElementById("far")!.getBoundingClientRect = (): DOMRect =>
      ({
        left: 500,
        top: 500,
        right: 540,
        bottom: 540,
        width: 40,
        height: 40,
      }) as DOMRect;
    expect(getBackdrop(document.getElementById("t")!).hasImage).toBe(false);
  });

  it("is found through the paint stack wherever it sits in the DOM", (): void => {
    document.body.innerHTML =
      "<div id='wrap'><h2 id='t'>Title</h2><div id='shade' style='background:rgba(0, 0, 0, 0.5)'></div>" +
      "<img id='photo' src='hero.jpg' alt=''></div>";
    const stack: Element[] = ["t", "shade", "photo", "wrap"].map(
      (id: string): Element => document.getElementById(id)!,
    );
    (
      document as unknown as { elementsFromPoint?: () => Element[] }
    ).elementsFromPoint = (): Element[] => stack;
    const backdrop: ReturnType<typeof getBackdrop> = getBackdrop(stack[0]);
    expect(backdrop.source).toBe(stack[2]);
    expect(backdrop.hasImage).toBe(true);

    document.getElementById("shade")!.style.background = "rgb(10, 20, 30)";
    const solid: ReturnType<typeof getBackdrop> = getBackdrop(stack[0]);
    expect(solid.hasImage).toBe(false);
    expect(solid.colors).toEqual([[10, 20, 30, 1]]);
    delete (document as unknown as { elementsFromPoint?: () => Element[] })
      .elementsFromPoint;
  });
});
