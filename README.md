# Accessibility Resolver

WCAG 2.0–2.2 scanner, safe auto-fixer, and DOM watcher.
By **Yaron Koresh** · [MIT License](LICENSE)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![WCAG 2.2](https://img.shields.io/badge/WCAG-2.2-green.svg)](https://www.w3.org/TR/WCAG22/)

---

## Install

**CDN** (auto-runs, exposes `AccessibilityResolver`):

```html
<script src="https://cdn.jsdelivr.net/gh/YaronKoresh/Accessibility-Resolver@v1.1.0/dist/index.js" defer></script>
```

Configure before loading via `window.accessibilityResolverOptions`.

**NPM**:

```bash
npm install accessibility-resolver
```

```js
import { AccessibilityScanner } from "accessibility-resolver";

const scanner = new AccessibilityScanner({ autoFix: false });
const report = await scanner.scan();
```

Use `accessibility-resolver/auto` to auto-run like the script tag.

---

## What It Does

1. Scans DOM & open shadow roots
2. Applies safe auto-fixes (verifies & reverts if ineffective)
3. Logs grouped report to console (`Critical`, `Moderate`, `Minor`, `Info`, `Auto-Fixed`)
4. Saves result to `window.accessibilityScanGlobalResults`
5. Watches DOM changes and rescans (throttled; silent if unchanged)

---

## WCAG Coverage

Skips unrendered content.

| Rule | Lvl | Since | Check | Auto-fix |
| --- | --- | --- | --- | --- |
| 1.1.1 Non-text Content | A | 2.0 | Missing text alt | — |
| 1.2.2 Captions | A | 2.0 | `video` without captions (embeds: Info) | — |
| 1.3.1 Info & Relationships | A | 2.0 | Empty headings, headerless tables, orphan `li` | — |
| 1.4.2 Audio Control | A | 2.0 | Autoplay audio without controls | — |
| 2.1.1 Keyboard | A | 2.0 | Unreachable clickables | — |
| 2.2.1 Timing Adjustable | A | 2.0 | Timed `meta refresh` | — |
| 2.2.2 Pause, Stop, Hide | A | 2.0 | `marquee`, control-less autoplay video, moving carousels | — |
| 2.4.1 Bypass Blocks | A | 2.0 | No skip link, `main`, or headings | — |
| 2.4.2 Page Titled | A | 2.0 | Missing `<title>` | — |
| 2.4.3 Focus Order | A | 2.0 | Positive `tabindex` | — |
| 2.4.4 Link Purpose | A | 2.0 | Generic link text without context | — |
| 3.1.1 Language of Page | A | 2.0 | Missing/invalid `html[lang]` | — |
| 3.3.2 Labels/Instructions | A | 2.0 | `placeholder`/`title`-only labels | — |
| 4.1.1 Parsing | A | 2.0 (removed in 2.2) | Duplicate `id` | — |
| 4.1.2 Name, Role, Value | A | 2.0 | Unnamed controls/frames, bad roles, focusable in `aria-hidden`, bad ARIA | Refs & typos |
| 1.4.3 Contrast (Min) | AA | 2.0 | Text/placeholder < 4.5:1 (3:1 large) | — |
| 1.4.4 Resize Text | AA | 2.0 | Zoom-blocking viewport meta | — |
| 2.4.6 Headings & Labels | AA | 2.0 | Empty `label`/`legend` | — |
| 2.4.7 Focus Visible | AA | 2.0 | Missing outline; 0×0 focus stops | Outline |
| 3.1.2 Language of Parts | AA | 2.0 | Invalid `lang`; 40+ letter foreign script | — |
| 2.5.8 Target Size (Min) | AA | 2.2 | Targets < 24×24px without spacing | Yes |
| 2.4.13 Focus Appearance | AAA | 2.2 | Focus ring < 2px or < 3:1 contrast | Yes |

*Not checked (manual audit):* 1.2.x quality/AD, 1.3.2, 1.4.1, 1.4.5, 2.1.2, 2.3.1, 2.4.5, 3.2.x, 3.3.1/3/4.

---

## Conformance Target

Default: `2.2 AAA`. Example for Israeli IS 5568 (`2.0 AA`):

```js
new AccessibilityScanner({ conformanceTarget: { version: "2.0", level: "AA" } });
```

Out-of-target findings are logged as `Info` (`isBeyondTarget: true`), never fixed, counted in `beyondTargetCount`.

---

## Auto-Fixes

* **Target size:** Inline `min-width`/`min-height: 24px` (`autoFixTargetSize: false` to disable)
* **Focus ring:** Adds `data-ar-focus-fix` + high-contrast `:focus-visible` outline
* **ARIA ID ref:** Adds missing `id` to the single likely target
* **ARIA typo:** Fixes `aria-*` names 1 edit away from a single valid name

Fixed issues include `fix: { description, changes: [{ kind, name, before, after }] }`.

---

## Options

| Option | Default | Effect |
| --- | --- | --- |
| `autoFix` | `true` | Apply auto-fixes |
| `autoFixAAA` | `true` | Fix AAA issues |
| `autoFixTargetSize` | `true` | Fix target sizes |
| `conformanceTarget` | `{ version: "2.2", level: "AAA" }` | Target standard |
| `reportBeyondTarget` | `true` | Log out-of-target as Info |
| `checkPage` | `true` | Page-level checks on root |
| `probeFocus` | `true` | Focus failing targets to check style |
| `trackListeners` | `true` | Wrap `addEventListener` |
| `waitForMotion` | `true` | Wait up to 1s for motion to settle |
| `includeShadowDOM` | `true` | Scan/watch open shadow roots |
| `maxShadowDepth` | `10` | Max shadow nesting |
| `logResults` | `true` | Log console report |
| `mutationDebounceMs` | `750` | Rescan delay |

---

## API & Report

```js
const scanner = new AccessibilityResolver.AccessibilityScanner({ autoFix: false });
const report = await scanner.scan(document.querySelector("main"));
scanner.setupMutationObserver((next) => console.log(next.totalIssues));
```

* **Report:** `issues`, `newIssues`, `resolvedIssues`, `autoFixedIssues`, `totalIssues`, `autoFixedCount`, `unresolvedCount`, `beyondTargetCount`, `bySeverity`, `byLevel`, `conformanceTarget`, `duration`, `timestamp`, plus raw check outputs.
* **Core exports:** `AccessibilityScanner`, `init`, `quickScan`, `getIssues`, `exportIssues`, `clearIssues`, `logIssue`, `setAttributeAndLog`, `applyStylesAndLog`, `AR_CONFIG`.
* **Checkers & utils:** `run*Checks`, `check*`, `computeAccessibleName`, `getBackdrop`, `getClickSignal`, `validateARIAReferences`, `repair*ARIA*`, `WCAG_CRITERIA`, `traverseShadowDOM`, `querySelectorAllWithShadow`.

---

## Limits

* Modern Chrome, Edge, Firefox, Safari.
* Cross-origin CSS/images (no CORS) unreadable; images logged as Info.
* Native click listeners added before the script loads are seen only via jQuery (incl. delegated), React, Vue, Solid, behaviour attributes (`data-bs-toggle`, `ng-click`, `x-on:click`, …), or pointer cursor. Load the script first, without `defer`, to see them all.
* Text over `video`/`canvas` is measured against the current frame; layers behind text are read from the paint stack only inside the viewport.
* Closed shadow roots skipped.

---

## Contributing

Fork → branch → `npm run check` → PR ([CONTRIBUTING.md](CONTRIBUTING.md)).
Bugs: check [releases](https://github.com/YaronKoresh/Accessibility-Resolver/releases/latest) & [issues](https://github.com/YaronKoresh/Accessibility-Resolver/issues?q=is%3Aissue), then [open an issue](https://github.com/YaronKoresh/Accessibility-Resolver/issues/new).