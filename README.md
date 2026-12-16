# Accessibility Resolver

**A browser script that checks a page against WCAG 2.2 rules, fixes what it safely can, and keeps checking as the page changes.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![WCAG 2.2](https://img.shields.io/badge/WCAG-2.2-green.svg)](https://www.w3.org/TR/WCAG22/)

---

## 📋 Table of Contents

- [About](#about)
- [Features](#features)
- [Installation](#installation)
- [Usage](#usage)
- [API](#api)
- [WCAG Coverage](#wcag-coverage)
- [Configuration](#configuration)
- [Browser Support](#browser-support)
- [Contributing](#contributing)
- [Support](#support)
- [License](#license)

---

## About

Accessibility Resolver is a TypeScript library, shipped as a browser script and as an ES module, that scans a page for accessibility problems, applies automatic fixes where they are safe, and reports everything to the browser console. Created by **Yaron Koresh**.

### Key Capabilities

- **Automatic checks** for target size, focus visibility and focus appearance, for broken ARIA ID references and for unknown ARIA attribute names
- **Automatic fixes** for undersized targets and removed focus indicators, each checked again after it is applied and undone when it did not help
- **Fixes for ARIA mistakes that have one clear answer**: a missing ID reference whose target is obvious, and a misspelled `aria-*` attribute name
- **Manual repair helpers** for ARIA ID references
- **Shadow DOM support**: open shadow roots are scanned, and their own styles and ID scopes are respected
- **Live monitoring**: a MutationObserver rescans the page after DOM changes, including changes inside open shadow roots, without reacting to its own fixes
- **Detailed reporting**: console reports grouped by severity, plus a structured report object

---

## Features

### 🔍 Checks

| Check | What it does |
|-------|--------------|
| **Target Size (2.5.8)** | Flags interactive targets smaller than 24×24 CSS pixels, unless a 24px circle centered on each undersized target clears every other target and every other undersized target's circle, or the target sits inline in a sentence |
| **Focus Visible (2.4.7)** | Flags a target whose focus indicator is removed by the page styles and not replaced. The outline counts as removed when a rule that matches the target, a `:focus` or `:focus-visible` rule for it, or its inline style sets `outline-style: none`, an outline width of 0 or a transparent outline color. The target still passes when a matching `:focus` or `:focus-visible` rule declares a visible outline, a `box-shadow` other than `none`, or any border, background or text-decoration property. It also passes when such an indicator is drawn somewhere else while the target has focus: by a `:focus-within` rule for the target or one of its ancestors (`.field:focus-within`), by a rule for an existing sibling or descendant of the focused target (`input:focus + span`), or by a rule for a pseudo-element of the target (`button:focus-visible::after`). Competing outline declarations are resolved by `!important`, then selector specificity, then source order; cascade layers are not considered. An outline value given as a custom property (`outline: var(--focus-ring)`) cannot be resolved and is treated as visible. A target whose outline is never removed keeps the browser's default focus ring and passes |
| **Focus Appearance (2.4.13)** | Measures the outline or box-shadow a target gets from its `:focus` and `:focus-visible` rules: thickness of at least 2px and contrast of at least 3:1 against the background, with translucent colors blended first |
| **ARIA ID references (4.1.2)** | Validates `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns`, `aria-details`, `aria-flowto`, `aria-errormessage` and `aria-activedescendant`, and reports IDs that do not exist or that sit outside the element's shadow root. Each report includes the element's `aria-expanded` state, and a missing `aria-controls` or `aria-activedescendant` target on an element with `aria-expanded="false"` is reported as Minor instead of Moderate, because the popup may not be rendered yet. When a missing ID has a likely intended target in the same document or shadow root (a similar `id`, a similar class name, or the nearest element with the expected popup role), the recommendation names it; the DOM is not changed |
| **ARIA attribute names (4.1.2)** | Reports `aria-*` attributes that are not defined by WAI-ARIA, such as a misspelled `aria-labeledby` |

### 🛠️ Automatic Fixes

| Fix | What it changes |
|-----|-----------------|
| **Target size** | Sets an inline `min-width` and `min-height` of 24px, and turns inline targets into `inline-block` so the minimum applies. On by default; turn it off with `autoFixTargetSize: false` |
| **Focus indicator** | Adds a visible `:focus-visible` outline style whose color is chosen to contrast with the element's background (blue by default, white or black on backgrounds where blue is too close; the choice is the value of `data-ar-focus-fix`: `true`, `light` or `dark`), inside the target's shadow root when it has one. Applied to targets that fail Focus Visible (2.4.7). Targets that fail only Focus Appearance (2.4.13, level AAA) are fixed too, because `autoFixAAA` is `true` by default; set `autoFixAAA: false` to report them as Minor and leave the element unchanged |
| **Missing ARIA ID target** | When `aria-controls`, `aria-owns` or `aria-activedescendant` (or another ID reference) points to an ID that does not exist, and the scanner found a likely intended element that has no `id`, the element gets the missing `id`. Only a suggested element without an `id` is changed, so an element that already has another `id` is never renamed. The reference is validated again and the change is undone when it still fails. The suggestion is a guess (a similar class name, or the nearest element with the expected popup role), so check the `fix` record |
| **Misspelled ARIA attribute** | When an unknown `aria-*` name is one edit away from exactly one WAI-ARIA attribute (`aria-labeledby` to `aria-labelledby`) and the element does not already have the correct one, the attribute is renamed and keeps its value. Ambiguous names such as `aria-auto` are only reported |

Each fix is verified. After a fix is applied the same check runs again on the element; when it still fails, the changes are undone (the inline styles or the `data-ar-focus-fix` attribute, and the injected `style` element when no other element uses it) and the issue stays open without a `fix` record. This happens, for example, when `max-width` caps the target, when the element ignores `min-width` (such as an SVG link), or when an inline `outline: none !important` together with `box-shadow: none !important` beats the injected focus rule. In an environment without layout, such as jsdom, every element measures 0x0, so the target size fix never verifies and is never reported.

Other ARIA ID reference problems are not repaired by the scanner. `repairARIAReference(element, attribute)` and `repairElementARIAReferences(element)` are manual helpers: they keep only the IDs that resolve, remove the attribute when none do, and return the new value or the list of changed attributes. They log no issue and create no `fix` record; wrap the call in `captureElementFix` to get the before and after values.

The target size fix changes the size of the target and can change its `display` value, which can shift a layout that depends on the smaller size. On pages where that happens, set the target size in the page's own CSS, or turn the fix off with `autoFixTargetSize: false`.

A focus result is marked as fixed only when the check passes again after the style is added.

---

## Installation

### CDN

```html
<script src="https://cdn.jsdelivr.net/gh/YaronKoresh/Accessibility-Resolver@v1.0.2/dist/index.js" defer></script>
```

> **Note:** For production, pin a specific version or commit hash. Replace `v1.0.2` with the version you want.

### Self-Hosted

Download `dist/index.js` and add it to your page:

```html
<script src="/path/to/index.js" defer></script>
```

### NPM

```bash
npm install accessibility-resolver
```

The package has two entry points.

`accessibility-resolver` is the library entry. Importing it runs nothing: no scan, no fixes, no console output and no observer. Create a scanner and call it when you want a scan:

```javascript
import { AccessibilityScanner } from "accessibility-resolver";

const scanner = new AccessibilityScanner({ autoFix: false });
const report = await scanner.scan();
```

`init()` is exported from the same entry and starts the automatic behaviour described under [Usage](#usage) when you call it.

`accessibility-resolver/auto` is an ES module (`dist/auto.mjs`) that exports the same names as the library entry and also starts the automatic behaviour: importing it scans the page as soon as the DOM is ready, as the script tag does. It does not create the `AccessibilityResolver` global; only the script tag does:

```javascript
import "accessibility-resolver/auto";
```

---

## Usage

The automatic behaviour belongs to the script tag (`dist/index.js`) and to the `accessibility-resolver/auto` entry. Once either loads and the DOM is ready, Accessibility Resolver:

1. Scans the page, including open shadow roots
2. Applies automatic fixes
3. Logs a report to the browser console
4. Stores the report in `window.accessibilityScanGlobalResults`
5. Rescans after DOM changes

The `accessibility-resolver` library entry does none of this on import; see [NPM](#npm).

### Console Output

- **Critical**, **Moderate**, **Minor** and **Info** groups list unresolved issues with the element, a recommendation and the WCAG criterion
- **Issues Found**, **Auto-Fixed** and **Still Open** count what the scan found, what it corrected automatically and what is left
- A collapsed **Auto-Fixed: N** group lists every automatic fix: what was found (the issue message, with its measurements), the element, the WCAG criterion, a one-line description of the fix, and each change read from the element before and after the fix, such as `style min-width: (none) -> 24px` or `attribute data-ar-focus-fix: (none) -> "true"`. `(none)` means the attribute or style declaration was absent. The group is left out when nothing was fixed
- The WCAG 2.2 line counts element checks, not success criteria, and turns red only when a check is still failing
- The closing line covers only the checks that ran; see [WCAG Coverage](#wcag-coverage)
- A rescan after a DOM change prints the full current report, in the same format as the first scan, preceded by one line such as `[Rescan] Changes since the previous scan: 1 new open, 0 newly fixed, 0 resolved.` The numbers in every report add up on their own: `Issues Found` is `Auto-Fixed` plus `Still Open`, where `Auto-Fixed` counts every fix this scanner applied to an element that is still on the page, and the Auto-Fixed list shows each of them with its changes. A rescan that finds no difference prints only `[Rescan] No change since the previous scan. The report above is still current.` The report object still lists the difference in `newIssues` and `resolvedIssues`. A scan that takes long delays the next rescan to three times its duration, so a page that keeps changing cannot keep the scanner busy

### Scan Results

```javascript
console.log(window.accessibilityScanGlobalResults);
```

---

## API

The script (`dist/index.js`), loaded with a classic script tag, exposes a global `AccessibilityResolver` object. The `accessibility-resolver` and `accessibility-resolver/auto` entries export the same names as ES module exports and create no global.

```javascript
const scanner = new AccessibilityResolver.AccessibilityScanner({
  includeShadowDOM: true,
  autoFix: false,
  logResults: false,
});

const report = await scanner.scan(document.querySelector("main"));
console.log(report.totalIssues, report.bySeverity, report.wcag22Results);

scanner.setupMutationObserver((nextReport) => {
  console.log("Rescanned", nextReport.totalIssues);
}, document.querySelector("main"));
```

| Export | Purpose |
|--------|---------|
| `AccessibilityScanner` | Runs scans with `scan(root)`, watches a root with `setupMutationObserver(callback, root)`, stops watching with `disconnectMutationObserver()`, lists the shadow roots it currently watches with `getObservedShadowRoots()`, and returns a copy of the issues of its last scan with `getIssues()` |
| `quickScan(options)` | Scans the whole document once |
| `init()` | Starts the automatic behaviour: scan, fixes, console report, `window.accessibilityScanGlobalResults` and rescans |
| `getIssues()`, `exportIssues()`, `clearIssues()` | Read or empty the shared issue log. After each scan the shared log holds a copy of the issues of the most recent finished scan, from whichever scanner ran it |
| `logIssue`, `setAttributeAndLog`, `applyStylesAndLog` | Add an issue to the shared issue log. Issues added this way are not part of any scan report. `setAttributeAndLog` and `applyStylesAndLog` record what they changed in the issue's `fix`; `logIssue` takes an optional `fix` as its last argument. `applyStylesAndLog` accepts kebab-case or camelCase property names and values ending in `!important`. When a value is not accepted by the browser, it undoes what it set, logs the issue as open without a `fix` and returns `0` |
| `captureElementFix(element, apply)`, `snapshotElement`, `diffElementSnapshots`, `formatAutoFixChange` | Record what a change did to an element: `captureElementFix` reads the attributes and inline style declarations, runs `apply`, reads them again and returns `{ result, changes }`. `formatAutoFixChange(change)` returns the console form of one change |
| `runWCAG22Checks`, `checkTargetSize`, `checkFocusVisible`, `checkFocusAppearance` | Run the checks directly |
| `getWCAG22Summary(results)` | Counts results: `total`, `passed`, `failed`, `targetSizeIssues`, `focusVisibleIssues`, `focusAppearanceIssues` |
| `autoFixWCAG22Results(results, options)`, `autoFixTargetSize`, `autoFixFocusAppearance` | Apply the automatic fixes. `options` is optional: `includeAAA` (default `true`) also fixes Focus Appearance (2.4.13) failures, and `targetSize` (default `true`) controls the target size fix. `autoFixWCAG22Results` verifies each fix and undoes one that did not help; `autoFixTargetSize` and `autoFixFocusAppearance` apply the change to one element without verifying it |
| `validateARIAReferences`, `validateARIAReference`, `repairARIAReference`, `repairElementARIAReferences` | Validate ARIA ID references, and repair them on request. The repair helpers are not called by the scanner and produce no issue and no `fix` record |
| `suggestARIATarget(element, attribute, missingId)` | Returns the element a missing ID reference most likely meant, or `null` |
| `describeARIATarget(element)`, `getARIAExpandedState(element)` | Short description of a suggested element such as `<ul class="ew-combobox-list">`, and the `aria-expanded` state as `true`, `false` or `null` |
| `findUnknownARIAAttributes` | List `aria-*` attributes that WAI-ARIA does not define |

Each `ARIAValidationResult` carries `expanded` (`true` or `false` from `aria-expanded="true"` or `"false"`, otherwise `null`) and `suggestions`, an object that maps each missing ID to its suggested element. `suggestARIATarget` looks only inside the referencing element's own document or shadow root, in this order:

1. An element whose `id` contains the missing ID or is contained in it, ignoring case, when both are at least 3 characters long.
2. An element with a class name equal to the missing ID, or matching it by the same rule.
3. For `aria-controls`, `aria-owns` and `aria-activedescendant`: the nearest element whose `role` matches the expected popup. The expected role is the `aria-haspopup` value when it is `listbox`, `menu`, `tree`, `grid` or `dialog`, `menu` when it is `true`, and `listbox` when the element has `role="combobox"`. Following siblings are searched first, then the element's descendants, then preceding siblings, then the same around each ancestor.

The referencing element itself is never suggested.
| `traverseShadowDOM`, `querySelectorAllWithShadow` | Query elements across open shadow roots |

### Scan Report

Each scanner keeps the issues of its own scans. A report holds only the issues found by that scan, so two scanners that scan different roots do not see each other's issues.

| Field | Description |
|-------|-------------|
| `issues` | Every issue the scan found |
| `newIssues` | Issues that the previous scan of the same scanner did not have. For the first scan this equals `issues` |
| `resolvedIssues` | Unresolved issues from the previous scan of the same scanner that this scan no longer has. Issues the previous scan fixed automatically are left out. Empty for the first scan |
| `autoFixedIssues` | The issues of this scan that were fixed automatically, each with its `fix` record |
| `totalIssues`, `autoFixedCount`, `unresolvedCount` | Counts of `issues`, of those fixed automatically and of those still open |
| `bySeverity`, `byLevel` | `issues` grouped by severity and by WCAG level |
| `shadowDOMInfo`, `ariaValidation`, `wcag22Results` | Details from the shadow DOM traversal, the ARIA reference validation and the WCAG 2.2 checks |
| `duration`, `timestamp` | Scan time in milliseconds and the time the scan started |

Two issues are the same when they are on the same element and have the same message and WCAG criterion.

### Fix Records

Every issue that the scanner, `setAttributeAndLog` or `applyStylesAndLog` fixed automatically (`isAutofixed: true`) carries a `fix` field, in scan reports and in `getIssues()` / `exportIssues()`. Each report, each `getIssues()` / `exportIssues()` call and each `wcag22Results` entry gets its own copy of the record, so editing one does not change the scanner's stored issues or another report. It holds plain strings only, so it survives `JSON.stringify`:

```javascript
{
  description: "Set inline styles so the target measures at least 24px in each direction.",
  changes: [
    { kind: "style", name: "min-width", before: null, after: "24px" },
    { kind: "style", name: "min-height", before: null, after: "24px" },
  ],
}
```

| Field | Description |
|-------|-------------|
| `kind` | `attribute`, `style` (one inline style declaration), `class` (the `class` attribute) or `other` (a change outside the element, such as the injected `style#ar-focus-appearance-fix` element) |
| `name` | The attribute name, the CSS property name, or a label for an `other` change |
| `before`, `after` | The value before and after the fix, or `null` when it was absent. An `!important` declaration keeps its ` !important` suffix |

The changes are the difference between the element's attributes and inline style declarations read immediately before and immediately after the fix; nothing is assumed. A fix that found its value already in place records no change for it. The focus fix adds its `style` element once per document or shadow root, so only the first element there whose fix was kept lists it. In a document other than the global one, the `style` element goes into the head of the document that owns the element. When one focus fix resolves both a 2.4.7 and a 2.4.13 issue on an element, both issues carry the same changes. `WCAG22CheckResult` carries the same `fix` field after `autoFixWCAG22Results`.

### Live Monitoring and Shadow DOM

`setupMutationObserver` watches the given root and, when `includeShadowDOM` is on, every open shadow root under it down to `maxShadowDepth`, so a change such as `aria-expanded` toggling on an element inside a shadow root starts a rescan. The shadow roots are collected again after every rescan, so a shadow root that is added with new content is watched from the rescan that the insertion starts. While it is watching, the scanner wraps `Element.prototype.attachShadow`, so an open shadow root attached later to an element that is already inside the watched root (a lazily rendered component, or a custom element upgraded late) is watched at once and starts a rescan. The original `attachShadow` is put back when the last watching scanner calls `disconnectMutationObserver()`. With `includeShadowDOM: false` nothing is wrapped. Closed shadow roots are not watched. The observer is disconnected from all roots while a scan runs, so the scanner's own fixes never start a rescan, and `disconnectMutationObserver()` stops all of it.

### Scanner Options

| Option | Default | Description |
|--------|---------|-------------|
| `includeShadowDOM` | `true` | Scan inside open shadow roots, and watch them for changes |
| `autoFix` | `true` | Apply automatic fixes |
| `autoFixAAA` | `true` | Also fix level AAA failures (Focus Appearance, 2.4.13). When `false` they are reported as Minor and the element is not changed |
| `autoFixTargetSize` | `true` | Apply the target size fix. When `false`, undersized targets are reported and their size is not changed |
| `logResults` | `true` | Print the console report |
| `maxShadowDepth` | `10` | Deepest nested shadow root to scan and to watch |
| `mutationDebounceMs` | `750` | Delay before rescanning after DOM changes |

---

## WCAG Coverage

| Criterion | Level | Checked | Auto-fixed |
|-----------|-------|---------|------------|
| 2.5.8 Target Size (Minimum) | AA | ✅ | ✅ |
| 2.4.7 Focus Visible | AA | ✅ | ✅ |
| 2.4.13 Focus Appearance | AAA | ✅ | ✅, unless `autoFixAAA: false` |
| 4.1.2 Name, Role, Value (ARIA ID references) | A | ✅ | When the intended element is clear; otherwise manual, with `repairARIAReference` |
| 4.1.2 Name, Role, Value (ARIA attribute names) | A | ✅ | Misspellings with one clear match |

---

## Configuration

`AR_CONFIG` (`AccessibilityResolver.AR_CONFIG` in the browser script) holds the thresholds the checks read on every scan. These four values are all it contains:

| Option | Default | Description |
|--------|---------|-------------|
| `WCAG_22_MIN_TARGET_SIZE_PX` | 24 | Minimum target size and spacing circle diameter |
| `WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX` | 2 | Minimum focus indicator thickness |
| `WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST` | 3 | Minimum focus indicator contrast |
| `MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS` | 750 | Default rescan delay |

---

## Browser Support

Any current browser with support for MutationObserver, Shadow DOM and `:focus-visible`: Chrome, Edge, Firefox and Safari.

Focus styles from cross-origin stylesheets cannot be read by the page, so targets styled only by such sheets are reported without their focus indicator in the Focus Appearance check, and an outline removed only by such a sheet is not seen by the Focus Visible check. The browser's built-in focus ring is not a stylesheet rule: Focus Visible accepts it, and Focus Appearance does not measure it.

---

## Contributing

1. **Fork** the repository
2. **Create** a branch (`git checkout -b feat/your-change`)
3. **Run** `npm run check`
4. **Commit** your changes
5. **Open** a Pull Request

See [CONTRIBUTING.md](CONTRIBUTING.md) for code style rules.

---

## Support

1. Check the [latest release](https://github.com/YaronKoresh/Accessibility-Resolver/releases/latest)
2. Search [existing issues](https://github.com/YaronKoresh/Accessibility-Resolver/issues?q=is%3Aissue)
3. Open a [new issue](https://github.com/YaronKoresh/Accessibility-Resolver/issues/new) with the browser and version, steps to reproduce, expected and actual behavior, and any console errors

---

## License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

---

**Made with ❤️ for a more accessible web**
