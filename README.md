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

Accessibility Resolver is a TypeScript library, shipped as a single browser script, that scans a page for accessibility problems, applies automatic fixes where they are safe, and reports everything to the browser console. Created by **Yaron Koresh**.

### Key Capabilities

- **Automatic checks** for WCAG 2.2 target size and focus appearance, for broken ARIA ID references and for unknown ARIA attribute names
- **Automatic fixes** for undersized targets, missing focus indicators and repairable ARIA references
- **Shadow DOM support**: open shadow roots are scanned, and their own styles and ID scopes are respected
- **Live monitoring**: a MutationObserver rescans the page after DOM changes, without reacting to its own fixes
- **Detailed reporting**: console reports grouped by severity, plus a structured report object

---

## Features

### 🔍 Checks

| Check | What it does |
|-------|--------------|
| **Target Size (2.5.8)** | Flags interactive targets smaller than 24×24 CSS pixels, unless a 24px circle centered on each undersized target clears every other target and every other undersized target's circle, or the target sits inline in a sentence |
| **Focus Appearance (2.4.13)** | Measures the outline or box-shadow a target gets from its `:focus` and `:focus-visible` rules: thickness of at least 2px and contrast of at least 3:1 against the background, with translucent colors blended first |
| **ARIA ID references (4.1.2)** | Validates `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns`, `aria-details`, `aria-flowto`, `aria-errormessage` and `aria-activedescendant`, and reports IDs that do not exist or that sit outside the element's shadow root |
| **ARIA attribute names (4.1.2)** | Reports `aria-*` attributes that are not defined by WAI-ARIA, such as a misspelled `aria-labeledby` |

### 🛠️ Automatic Fixes

| Fix | What it changes |
|-----|-----------------|
| **Target size** | Sets a 24px minimum width and height, and turns inline targets into inline-block so the minimum applies |
| **Focus indicator** | Adds a visible `:focus-visible` outline style, inside the target's shadow root when it has one |
| **ARIA references** | `repairARIAReference` keeps only the IDs that resolve and removes the attribute when none do |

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

```javascript
import "accessibility-resolver";
```

---

## Usage

Once the script loads, Accessibility Resolver:

1. Scans the page, including open shadow roots
2. Applies automatic fixes
3. Logs a report to the browser console
4. Rescans after DOM changes

### Console Output

- **Critical**, **Moderate**, **Minor** and **Info** groups list unresolved issues with the element, a recommendation and the WCAG criterion
- **Auto-Fixed** counts the issues that were corrected automatically

### Scan Results

```javascript
console.log(window.accessibilityScanGlobalResults);
```

---

## API

The script exposes a global `AccessibilityResolver` object.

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
| `AccessibilityScanner` | Runs scans with `scan(root)` and watches a root with `setupMutationObserver(callback, root)` |
| `quickScan(options)` | Scans the whole document once |
| `runWCAG22Checks`, `checkTargetSize`, `checkFocusAppearance` | Run the WCAG 2.2 checks directly |
| `autoFixWCAG22Results`, `autoFixTargetSize`, `autoFixFocusAppearance` | Apply the automatic fixes |
| `validateARIAReferences`, `validateARIAReference`, `repairARIAReference` | Validate and repair ARIA ID references |
| `findUnknownARIAAttributes` | List `aria-*` attributes that WAI-ARIA does not define |
| `traverseShadowDOM`, `querySelectorAllWithShadow` | Query elements across open shadow roots |

### Scanner Options

| Option | Default | Description |
|--------|---------|-------------|
| `includeShadowDOM` | `true` | Scan inside open shadow roots |
| `autoFix` | `true` | Apply automatic fixes |
| `logResults` | `true` | Print the console report |
| `maxShadowDepth` | `10` | Deepest nested shadow root to scan |
| `mutationDebounceMs` | `750` | Delay before rescanning after DOM changes |

---

## WCAG Coverage

| Criterion | Level | Checked | Auto-fixed |
|-----------|-------|---------|------------|
| 2.5.8 Target Size (Minimum) | AA | ✅ | ✅ |
| 2.4.13 Focus Appearance | AAA | ✅ | ✅ |
| 4.1.2 Name, Role, Value (ARIA ID references) | A | ✅ | Via `repairARIAReference` |
| 4.1.2 Name, Role, Value (ARIA attribute names) | A | ✅ | ❌ |

---

## Configuration

`AccessibilityResolver.AR_CONFIG` holds the thresholds the checks read on every scan:

| Option | Default | Description |
|--------|---------|-------------|
| `WCAG_22_MIN_TARGET_SIZE_PX` | 24 | Minimum target size and spacing circle diameter |
| `WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX` | 2 | Minimum focus indicator thickness |
| `WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST` | 3 | Minimum focus indicator contrast |
| `MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS` | 750 | Default rescan delay |

---

## Browser Support

Any current browser with support for MutationObserver, Shadow DOM and `:focus-visible`: Chrome, Edge, Firefox and Safari.

Focus styles from cross-origin stylesheets cannot be read by the page, so targets styled only by such sheets are reported without their focus indicator. The browser's built-in focus ring is not a stylesheet rule and is not counted.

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
