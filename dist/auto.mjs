// src/config/index.ts
var AR_CONFIG = {
  MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS: 750,
  WCAG_22_MIN_TARGET_SIZE_PX: 24,
  WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX: 2,
  WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST: 3
};

// src/utils/fix-record.ts
var readInlineStyles = (element) => {
  const styles = /* @__PURE__ */ new Map();
  const declaration = element.style;
  if (!declaration) return styles;
  for (let index = 0; index < declaration.length; index++) {
    const name = declaration.item(index);
    const value = declaration.getPropertyValue(name);
    const priority = declaration.getPropertyPriority(name);
    styles.set(name, priority ? `${value} !${priority}` : value);
  }
  return styles;
};
var snapshotElement = (element) => {
  const attributes = /* @__PURE__ */ new Map();
  for (const attribute of Array.from(element.attributes)) {
    if (attribute.name !== "style") {
      attributes.set(attribute.name, attribute.value);
    }
  }
  return { attributes, styles: readInlineStyles(element) };
};
var diffMaps = (kindOf, before, after) => {
  const changes = [];
  const names = /* @__PURE__ */ new Set([
    ...before.keys(),
    ...after.keys()
  ]);
  for (const name of names) {
    const previous = before.get(name) ?? null;
    const next = after.get(name) ?? null;
    if (previous !== next) {
      changes.push({ kind: kindOf(name), name, before: previous, after: next });
    }
  }
  return changes;
};
var diffElementSnapshots = (before, after) => {
  return [
    ...diffMaps(
      (name) => name === "class" ? "class" : "attribute",
      before.attributes,
      after.attributes
    ),
    ...diffMaps(() => "style", before.styles, after.styles)
  ];
};
var captureElementFix = (element, apply) => {
  const before = snapshotElement(element);
  const result = apply();
  return {
    result,
    changes: diffElementSnapshots(before, snapshotElement(element))
  };
};
var formatAutoFixChange = (change) => {
  const quote = change.kind === "attribute" || change.kind === "class";
  const show = (value) => {
    if (value === null) return "(none)";
    return quote ? `"${value}"` : value;
  };
  return `${change.kind} ${change.name}: ${show(change.before)} -> ${show(change.after)}`;
};
var cloneAutoFixRecord = (record) => ({
  description: record.description,
  changes: record.changes.map((change) => ({
    ...change
  }))
});
var IMPORTANT_KEYWORD = "important";
var splitStylePriority = (value) => {
  const trimmed = value.trim();
  if (trimmed.toLowerCase().endsWith(IMPORTANT_KEYWORD)) {
    const rest = trimmed.slice(0, trimmed.length - IMPORTANT_KEYWORD.length).trimEnd();
    if (rest.endsWith("!")) {
      return { value: rest.slice(0, -1).trim(), priority: "important" };
    }
  }
  return { value: trimmed, priority: "" };
};
var revertElementChanges = (element, changes) => {
  const declaration = element.style;
  for (const change of changes) {
    if (change.kind === "attribute" || change.kind === "class") {
      if (change.before === null) {
        element.removeAttribute(change.name);
      } else {
        element.setAttribute(change.name, change.before);
      }
    } else if (change.kind === "style" && declaration) {
      if (change.before === null) {
        declaration.removeProperty(change.name);
      } else {
        const previous = splitStylePriority(change.before);
        declaration.setProperty(change.name, previous.value, previous.priority);
      }
    }
  }
  if (declaration && declaration.length === 0 && element.getAttribute("style") === "" && !changes.some(
    (change) => change.kind === "style" && change.before !== null
  )) {
    element.removeAttribute("style");
  }
};

// src/utils/index.ts
var generatedUniqueElementIds = /* @__PURE__ */ new Set();
var generateUniqueElementId = (prefix = "ar-uid") => {
  let newId;
  let attempts = 0;
  do {
    newId = `${prefix}-${Math.random().toString(36).substring(2, 9)}${attempts > 0 ? "-" + attempts : ""}`;
    attempts++;
  } while (document.getElementById(newId) || generatedUniqueElementIds.has(newId));
  generatedUniqueElementIds.add(newId);
  return newId;
};
var isVisuallyHidden = (element) => {
  if (!element) return true;
  const style = window.getComputedStyle(element);
  return style.display === "none" || style.visibility === "hidden" || style.opacity === "0" || element.offsetWidth === 0 || element.offsetHeight === 0;
};
var MODERN_COLOR_PATTERN = /^(color|lab|lch|oklab|oklch)\(\s*([^)]*?)\s*\)$/i;
var clamp01 = (value) => Math.min(1, Math.max(0, value));
var encodeSrgbChannel = (linear) => {
  const value = clamp01(linear);
  const encoded = value <= 31308e-7 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
  return Math.round(clamp01(encoded) * 255);
};
var decodeSrgbChannel = (encoded) => {
  const sign = encoded < 0 ? -1 : 1;
  const value = Math.abs(encoded);
  return sign * (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
};
var multiplyMatrix = (matrix, [x, y, z]) => [
  matrix[0] * x + matrix[1] * y + matrix[2] * z,
  matrix[3] * x + matrix[4] * y + matrix[5] * z,
  matrix[6] * x + matrix[7] * y + matrix[8] * z
];
var XYZ_D65_TO_LINEAR_SRGB = [
  3.2409699419,
  -1.5373831776,
  -0.4986107603,
  -0.9692436363,
  1.8759675015,
  0.0415550574,
  0.0556300797,
  -0.2039769589,
  1.0569715142
];
var XYZ_D50_TO_LINEAR_SRGB = [
  3.1338561,
  -1.6168667,
  -0.4906146,
  -0.9787684,
  1.9161415,
  0.033454,
  0.0719453,
  -0.2289914,
  1.4052427
];
var LINEAR_P3_TO_XYZ_D65 = [
  0.4865709486,
  0.2656676932,
  0.1982172852,
  0.2289745641,
  0.6917385218,
  0.0792869141,
  0,
  0.0451133819,
  1.0439443689
];
var parseColorComponent = (token, percentScale) => {
  if (token === "none") return 0;
  const match = token.match(
    /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg)?$/i
  );
  if (!match) return null;
  const value = parseFloat(match[1]);
  return match[2] === "%" ? value / 100 * percentScale : value;
};
var parseComponents = (tokens, scales) => {
  const parts = tokens.map(
    (t, i) => parseColorComponent(t, scales[i])
  );
  return parts.some((v) => v === null) ? null : parts;
};
var polarToRectangular = (space, [light, second, third]) => {
  if (space === "lab" || space === "oklab") return [light, second, third];
  const radians = third * Math.PI / 180;
  return [light, second * Math.cos(radians), second * Math.sin(radians)];
};
var linearFromRgbSpace = (space, tokens) => {
  const parts = parseComponents(tokens, [1, 1, 1]);
  if (!parts) return null;
  if (space === "srgb-linear") return parts;
  const linear = [
    decodeSrgbChannel(parts[0]),
    decodeSrgbChannel(parts[1]),
    decodeSrgbChannel(parts[2])
  ];
  if (space === "srgb") return linear;
  return multiplyMatrix(
    XYZ_D65_TO_LINEAR_SRGB,
    multiplyMatrix(LINEAR_P3_TO_XYZ_D65, linear)
  );
};
var linearFromLab = (space, tokens) => {
  const parts = parseComponents(
    tokens,
    space === "lab" ? [100, 125, 125] : [100, 150, 360]
  );
  if (!parts) return null;
  const [light, a, b] = polarToRectangular(space, parts);
  const fy = (light + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inverse = (t) => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
  const y = light > 8 ? fy ** 3 : light / (24389 / 27);
  return multiplyMatrix(XYZ_D50_TO_LINEAR_SRGB, [
    inverse(fx) * 0.96422,
    y,
    inverse(fz) * 0.82521
  ]);
};
var linearFromOklab = (space, tokens) => {
  const parts = parseComponents(
    tokens,
    space === "oklab" ? [1, 0.4, 0.4] : [1, 0.4, 360]
  );
  if (!parts) return null;
  const [light, a, b] = polarToRectangular(space, parts);
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ];
};
var parseModernCssColor = (colorString) => {
  const match = colorString.trim().match(MODERN_COLOR_PATTERN);
  if (!match) return null;
  const fn = match[1].toLowerCase();
  const [body, alphaToken] = match[2].split("/").map((p) => p.trim());
  const tokens = body.toLowerCase().split(/\s+/).filter(Boolean);
  const space = fn === "color" ? tokens.shift() ?? "" : fn;
  if (tokens.length !== 3) return null;
  let alpha = 1;
  if (alphaToken !== void 0) {
    const parsedAlpha = parseColorComponent(
      alphaToken.toLowerCase(),
      1
    );
    if (parsedAlpha === null) return null;
    alpha = clamp01(parsedAlpha);
  }
  let linear = null;
  if (space === "srgb" || space === "srgb-linear" || space === "display-p3") {
    linear = linearFromRgbSpace(space, tokens);
  } else if (space === "lab" || space === "lch") {
    linear = linearFromLab(space, tokens);
  } else if (space === "oklab" || space === "oklch") {
    linear = linearFromOklab(space, tokens);
  }
  if (!linear) return null;
  return [
    encodeSrgbChannel(linear[0]),
    encodeSrgbChannel(linear[1]),
    encodeSrgbChannel(linear[2]),
    alpha
  ];
};
var parseCssColorString = (colorString) => {
  if (!colorString || typeof colorString !== "string") {
    return [0, 0, 0, 0];
  }
  const div = document.createElement("div");
  Object.assign(div.style, {
    color: "transparent",
    backgroundColor: "transparent",
    display: "none"
  });
  if (!document.body) {
    return [0, 0, 0, 0];
  }
  document.body.appendChild(div);
  try {
    div.style.color = colorString;
    const compColor = window.getComputedStyle(div).color;
    const match = compColor.match(
      /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/
    );
    if (match) {
      return [
        +match[1],
        +match[2],
        +match[3],
        match[4] !== void 0 ? parseFloat(match[4]) : 1
      ];
    }
    const modern = parseModernCssColor(compColor);
    if (modern) return modern;
  } catch (err) {
    console.error(err);
  } finally {
    div.remove();
  }
  return [0, 0, 0, 0];
};
var getLuminanceFromRgb = (rgbArray) => {
  const [r, g, b] = rgbArray.map((v) => {
    const normalized = v / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
var getContrastRatioBetweenColors = (rgba1, rgba2) => {
  const lum1 = getLuminanceFromRgb(rgba1);
  const lum2 = getLuminanceFromRgb(rgba2);
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
};
var blendColors = (fgRgba, bgRgba) => {
  const alpha = fgRgba[3];
  if (alpha >= 1) return fgRgba;
  return [
    Math.round(fgRgba[0] * alpha + bgRgba[0] * (1 - alpha)),
    Math.round(fgRgba[1] * alpha + bgRgba[1] * (1 - alpha)),
    Math.round(fgRgba[2] * alpha + bgRgba[2] * (1 - alpha)),
    1
  ];
};
var getEffectiveBackgroundColorOfElement = (element) => {
  let currentElement = element;
  const layers = [];
  while (currentElement) {
    const style = window.getComputedStyle(currentElement);
    const bg = parseCssColorString(style.backgroundColor);
    if (bg[3] > 0) {
      layers.push(bg);
      if (bg[3] >= 1) break;
    }
    if (currentElement.parentElement) {
      currentElement = currentElement.parentElement;
    } else {
      const rootNode = currentElement.getRootNode();
      currentElement = typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot ? rootNode.host : null;
    }
  }
  let resultBg = [255, 255, 255, 1];
  for (let i = layers.length - 1; i >= 0; i--) {
    resultBg = blendColors(layers[i], resultBg);
  }
  return resultBg;
};
var isTextLargeForWCAG = (element) => {
  const style = window.getComputedStyle(element);
  const fontSize = parseFloat(style.fontSize);
  const fontWeight = parseInt(style.fontWeight, 10) || (style.fontWeight === "bold" ? 700 : 400);
  return fontSize >= 24 || fontSize >= 18.66 && fontWeight >= 700;
};
var rgbToHsl = (r, g, b) => {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  return [h, s, l];
};
var hslToRgb = (h, s, l) => {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p2, q2, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p2 + (q2 - p2) * 6 * t;
      if (t < 1 / 2) return q2;
      if (t < 2 / 3) return p2 + (q2 - p2) * (2 / 3 - t) * 6;
      return p2;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
};
var escapeHtml = (str) => {
  const escapeMap = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  return str.replace(/[&<>"']/g, (char) => escapeMap[char]);
};
var hasAriaLabel = (el) => {
  const label = el.getAttribute("aria-label");
  return !!label && label.trim().length > 0;
};
var hasAriaLabelledby = (el) => {
  const labelledby = el.getAttribute("aria-labelledby");
  if (!labelledby) return false;
  const root = el.getRootNode?.() ?? document;
  const inShadowRoot = root.nodeType === 11 && Boolean(root.host);
  const findById = (id) => {
    const scoped = typeof root.getElementById === "function" ? root.getElementById(id) : null;
    if (inShadowRoot) return scoped;
    return scoped ?? document.getElementById(id);
  };
  return labelledby.split(/\s+/).some((id) => {
    if (!id) return false;
    const labelEl = findById(id);
    return !!labelEl && !!labelEl.textContent?.trim();
  });
};
var BUTTON_LIKE_INPUT_TYPES = /* @__PURE__ */ new Set([
  "button",
  "submit",
  "reset"
]);
var hasTextOrValue = (el) => {
  const tag = el.tagName.toLowerCase();
  if (tag === "input") {
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    if (!BUTTON_LIKE_INPUT_TYPES.has(type)) return false;
    return (el.value?.trim() || "").length > 0;
  }
  if (tag === "select" || tag === "textarea") return false;
  return (el.textContent?.trim() || "").length > 0;
};
var hasImageWithAltInAnchor = (el) => {
  const img = el.querySelector("img[alt]");
  return !!img && (img.getAttribute("alt")?.trim().length ?? 0) > 0;
};
var hasImageAlt = (el) => {
  const alt = el.getAttribute("alt");
  return alt !== null;
};
var hasFigcaption = (el) => {
  const figure = el.closest("figure");
  return !!figure && !!figure.querySelector("figcaption");
};
var hasExplicitLabel = (el) => {
  const id = el.id;
  if (!id) return false;
  const root = el.getRootNode?.() ?? document;
  const scope = typeof root.querySelectorAll === "function" ? root : document;
  return Array.from(scope.querySelectorAll("label[for]")).some(
    (label) => label.getAttribute("for") === id
  );
};
var hasParentLabel = (el) => {
  return !!el.closest("label");
};
var hasTitleAttr = (el) => {
  const title = el.getAttribute("title");
  return !!title && title.trim().length > 0;
};
var hasAccessibleNameForElement = (element) => {
  if (hasAriaLabel(element)) return true;
  if (hasAriaLabelledby(element)) return true;
  if (hasTextOrValue(element)) return true;
  if (hasImageWithAltInAnchor(element)) return true;
  if (hasExplicitLabel(element) || hasParentLabel(element)) return true;
  if (hasTitleAttr(element)) return true;
  return false;
};
var getDeviceType = () => {
  const ua = navigator.userAgent;
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
    return "tablet";
  } else if (/Mobile|iP(hone|od)|Android|BlackBerry|IEMobile|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(
    ua
  )) {
    return "mobile";
  }
  return "desktop";
};
var getDeviceOrientation = () => {
  const type = screen?.orientation?.type;
  if (typeof type === "string") {
    return type.includes("portrait") ? "portrait" : "landscape";
  }
  const width = screen?.width ?? 0;
  const height = screen?.height ?? 0;
  return height > width ? "portrait" : "landscape";
};
var originalElementStylesMap = /* @__PURE__ */ new Map();
var storeOriginalInlineStyle = (element, cssProperty) => {
  if (!originalElementStylesMap.has(element)) {
    originalElementStylesMap.set(element, {});
  }
  const elementOriginalStyles = originalElementStylesMap.get(element);
  if (elementOriginalStyles[cssProperty] === void 0) {
    elementOriginalStyles[cssProperty] = element.style.getPropertyValue(cssProperty);
  }
};
var restoreOriginalInlineStyle = (element, cssProperty) => {
  if (originalElementStylesMap.has(element)) {
    const elementOriginalStyles = originalElementStylesMap.get(element);
    if (elementOriginalStyles[cssProperty] !== void 0) {
      element.style.setProperty(
        cssProperty,
        elementOriginalStyles[cssProperty]
      );
    } else {
      element.style.removeProperty(cssProperty);
    }
  }
};

// src/core/shadow-dom.ts
var getShadowRoot = (element) => {
  try {
    return element.shadowRoot;
  } catch {
    return null;
  }
};
var hasOpenShadowRoot = (element) => {
  return getShadowRoot(element) !== null;
};
var traverseShadowDOM = (root = document, options = {}) => {
  const { maxDepth = 10, selector, callback } = options;
  const result = {
    elements: [],
    shadowContextMap: /* @__PURE__ */ new Map(),
    shadowRootsCount: 0,
    maxDepthReached: 0
  };
  const traverse = (node, shadowRoot, depth) => {
    if (depth > maxDepth) return;
    result.maxDepthReached = Math.max(result.maxDepthReached, depth);
    for (const element of Array.from(node.querySelectorAll("*"))) {
      if (!selector || element.matches(selector)) {
        result.elements.push(element);
        result.shadowContextMap.set(element, shadowRoot);
        if (callback) {
          callback(element, shadowRoot, depth);
        }
      }
      const nestedShadowRoot = getShadowRoot(element);
      if (nestedShadowRoot) {
        result.shadowRootsCount++;
        traverse(nestedShadowRoot, nestedShadowRoot, depth + 1);
      }
    }
  };
  const rootElement = root instanceof Document ? root.documentElement : root;
  if (rootElement instanceof Element) {
    const rootShadow = getShadowRoot(rootElement);
    if (rootShadow) {
      result.shadowRootsCount++;
      traverse(rootShadow, rootShadow, 1);
    }
  }
  traverse(root, null, 0);
  return result;
};
var querySelectorAllWithShadow = (selector, root = document) => {
  const result = traverseShadowDOM(root, {
    selector
  });
  return result.elements;
};
var getInteractiveElementsWithShadow = (root = document) => {
  const interactiveSelector = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="option"], [role="menuitem"], [role="tab"], [role="treeitem"], [role="slider"], [role="spinbutton"], [role="switch"], [tabindex]:not([tabindex="-1"])';
  return querySelectorAllWithShadow(interactiveSelector, root);
};
var getHeadingElementsWithShadow = (root = document) => {
  return querySelectorAllWithShadow("h1, h2, h3, h4, h5, h6", root);
};
var getFormElementsWithShadow = (root = document) => {
  return querySelectorAllWithShadow(
    'input:not([type="hidden"]), select, textarea',
    root
  );
};
var getImageElementsWithShadow = (root = document) => {
  return querySelectorAllWithShadow('img, svg, [role="img"]', root);
};
var getLandmarkElementsWithShadow = (root = document) => {
  const landmarkSelector = 'main, header, footer, nav, aside, [role="main"], [role="banner"], [role="contentinfo"], [role="navigation"], [role="complementary"], [role="region"], [role="search"]';
  return querySelectorAllWithShadow(landmarkSelector, root);
};
var findShadowContext = (element, traversalResult) => {
  return traversalResult.shadowContextMap.get(element) ?? null;
};
var isInShadowDOM = (element) => {
  let node = element;
  while (node) {
    if (node instanceof ShadowRoot) {
      return true;
    }
    node = node.parentNode;
  }
  return false;
};
var getShadowHost = (element) => {
  let node = element;
  while (node) {
    if (node instanceof ShadowRoot) {
      return node.host;
    }
    node = node.parentNode;
  }
  return null;
};
var getRootNode = (element) => {
  return element.getRootNode();
};

// src/core/aria-validator.ts
var ARIA_ID_REFERENCE_ATTRIBUTES = [
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns"
];
var ARIA_MULTI_ID_REFERENCE_ATTRIBUTES = [
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns"
];
var ARIA_ATTRIBUTES = /* @__PURE__ */ new Set([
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
  "aria-valuetext"
]);
var findElementById = (id, contextElement) => {
  const root = getRootNode(contextElement);
  const element = root.getElementById?.(id) || root.querySelector?.(`#${CSS.escape(id)}`) || null;
  if (element) {
    return element;
  }
  return document.getElementById(id);
};
var findReachableElementById = (id, contextElement) => {
  const element = findElementById(id, contextElement);
  if (!element) return null;
  return isInShadowDOM(contextElement) && getRootNode(element) !== getRootNode(contextElement) ? null : element;
};
var ARIA_POPUP_REFERENCE_ATTRIBUTES = [
  "aria-activedescendant",
  "aria-controls",
  "aria-owns"
];
var ARIA_POPUP_ROLES = [
  "listbox",
  "menu",
  "tree",
  "grid",
  "dialog"
];
var MINIMUM_NEAR_MATCH_LENGTH = 3;
var getARIAExpandedState = (element) => {
  const value = element.getAttribute("aria-expanded");
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
};
var getTokens = (value) => {
  return (value || "").trim().split(/\s+/).filter((token) => token.length > 0);
};
var SUGGESTION_CANDIDATE_LIMIT = 2;
var activeRootIndexes = null;
var getRootIndex = (root) => {
  const cached = activeRootIndexes?.get(root);
  if (cached) return cached;
  const index = {
    root,
    idEntries: null,
    classEntries: null,
    candidates: /* @__PURE__ */ new Map()
  };
  activeRootIndexes?.set(root, index);
  return index;
};
var findNearIdMatches = (index, missingId) => {
  index.idEntries ??= Array.from(index.root.querySelectorAll("[id]")).filter(
    (candidate) => candidate.id.length >= MINIMUM_NEAR_MATCH_LENGTH
  ).map((candidate) => ({
    element: candidate,
    lowerId: candidate.id.toLowerCase()
  }));
  const lowerId = missingId.toLowerCase();
  const matches = [];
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
var findClassMatches = (index, missingId) => {
  index.classEntries ??= Array.from(index.root.querySelectorAll("[class]")).map(
    (element) => {
      const tokens = getTokens(element.getAttribute("class"));
      return {
        element,
        tokens,
        lowerTokens: tokens.map((token) => token.toLowerCase())
      };
    }
  );
  const exact = [];
  for (const entry of index.classEntries) {
    if (!entry.tokens.includes(missingId)) continue;
    exact.push(entry.element);
    if (exact.length === SUGGESTION_CANDIDATE_LIMIT) break;
  }
  const lowerId = missingId.toLowerCase();
  const near = [];
  if (exact.length < SUGGESTION_CANDIDATE_LIMIT && lowerId.length >= MINIMUM_NEAR_MATCH_LENGTH) {
    for (const entry of index.classEntries) {
      const isNear = entry.lowerTokens.some(
        (token) => token.length >= MINIMUM_NEAR_MATCH_LENGTH && (token.includes(lowerId) || lowerId.includes(token))
      );
      if (!isNear) continue;
      near.push(entry.element);
      if (near.length === SUGGESTION_CANDIDATE_LIMIT) break;
    }
  }
  return [...exact, ...near];
};
var firstOther = (candidates, element) => candidates.find((candidate) => candidate !== element) || null;
var getExpectedPopupRole = (element) => {
  const hasPopup = (element.getAttribute("aria-haspopup") || "").toLowerCase();
  if (ARIA_POPUP_ROLES.includes(hasPopup)) return hasPopup;
  if (hasPopup === "true") return "menu";
  return getTokens(element.getAttribute("role")).includes("combobox") ? "listbox" : null;
};
var hasRole = (candidate, role) => {
  return getTokens(
    (candidate.getAttribute("role") || "").toLowerCase()
  ).includes(role);
};
var findRoleInSubtree = (subtree, element, role, includeSubtreeRoot) => {
  const candidates = [
    ...includeSubtreeRoot ? [subtree] : [],
    ...Array.from(subtree.querySelectorAll("[role]"))
  ];
  return candidates.find(
    (candidate) => candidate !== element && hasRole(candidate, role)
  ) || null;
};
var findNearestRoleMatch = (element, role) => {
  let current = element;
  while (current) {
    let following = current.nextElementSibling;
    while (following) {
      const match = findRoleInSubtree(
        following,
        element,
        role,
        true
      );
      if (match) return match;
      following = following.nextElementSibling;
    }
    if (current === element) {
      const inner = findRoleInSubtree(
        element,
        element,
        role,
        false
      );
      if (inner) return inner;
    }
    let preceding = current.previousElementSibling;
    while (preceding) {
      const match = findRoleInSubtree(
        preceding,
        element,
        role,
        true
      );
      if (match) return match;
      preceding = preceding.previousElementSibling;
    }
    current = current.parentElement;
  }
  return null;
};
var suggestARIATarget = (element, attribute, missingId) => {
  const root = getRootNode(element);
  if (typeof root.querySelectorAll !== "function") return null;
  const index = getRootIndex(root);
  let candidates = index.candidates.get(missingId);
  if (!candidates) {
    candidates = {
      nearIds: findNearIdMatches(index, missingId),
      classMatches: null
    };
    index.candidates.set(missingId, candidates);
  }
  candidates.classMatches ??= findClassMatches(index, missingId);
  const isPopupReference = ARIA_POPUP_REFERENCE_ATTRIBUTES.includes(attribute);
  const expectedRole = isPopupReference ? getExpectedPopupRole(element) : null;
  const named = [
    ...candidates.nearIds,
    ...candidates.classMatches
  ].filter((candidate) => candidate !== element);
  const roleMatch = expectedRole ? named.find(
    (candidate) => hasRole(candidate, expectedRole)
  ) : void 0;
  if (roleMatch) return roleMatch;
  const idMatch = firstOther(candidates.nearIds, element);
  if (idMatch) return idMatch;
  const classMatch = firstOther(
    candidates.classMatches,
    element
  );
  if (classMatch) return classMatch;
  return expectedRole ? findNearestRoleMatch(element, expectedRole) : null;
};
var describeARIATarget = (element) => {
  const tagName = element.tagName.toLowerCase();
  const firstClass = getTokens(
    element.getAttribute("class")
  )[0];
  const role = element.getAttribute("role");
  if (element.id) return `<${tagName} id="${element.id}">`;
  if (firstClass) return `<${tagName} class="${firstClass}">`;
  if (role) return `<${tagName} role="${role}">`;
  return `<${tagName}>`;
};
var validateARIAReference = (element, attribute) => {
  const value = element.getAttribute(attribute);
  const result = {
    isValid: true,
    attribute,
    element,
    referencedIds: [],
    missingIds: [],
    unreachableIds: [],
    foundIds: [],
    crossesShadowBoundary: false,
    expanded: getARIAExpandedState(element),
    suggestions: /* @__PURE__ */ Object.create(null)
  };
  if (!value || value.trim() === "") {
    return result;
  }
  const isMultiRef = ARIA_MULTI_ID_REFERENCE_ATTRIBUTES.includes(attribute);
  const ids = isMultiRef ? value.trim().split(/\s+/).filter((id) => id.length > 0) : [value.trim()];
  result.referencedIds = ids;
  for (const id of ids) {
    const referencedElement = findElementById(id, element);
    if (!referencedElement) {
      result.missingIds.push(id);
      result.isValid = false;
      const suggestion = suggestARIATarget(
        element,
        attribute,
        id
      );
      if (suggestion) {
        result.suggestions[id] = suggestion;
      }
      continue;
    }
    if (isInShadowDOM(element) && getRootNode(element) !== getRootNode(referencedElement)) {
      result.crossesShadowBoundary = true;
      result.unreachableIds.push(id);
      result.isValid = false;
      continue;
    }
    result.foundIds.push(id);
  }
  const problems = [];
  if (result.missingIds.length > 0) {
    problems.push(`non-existent ID(s): ${result.missingIds.join(", ")}`);
  }
  if (result.unreachableIds.length > 0) {
    problems.push(
      `ID(s) outside its shadow root: ${result.unreachableIds.join(", ")}`
    );
  }
  if (problems.length > 0) {
    const expandedNote = result.expanded === null ? "" : ` (aria-expanded="${String(result.expanded)}")`;
    result.errorMessage = `ARIA reference "${attribute}" points to ${problems.join("; ")}${expandedNote}`;
  }
  return result;
};
var validateElementARIAReferences = (element) => {
  const results = [];
  for (const attr of ARIA_ID_REFERENCE_ATTRIBUTES) {
    if (element.hasAttribute(attr)) {
      results.push(validateARIAReference(element, attr));
    }
  }
  return results;
};
var validateARIAReferences = (root = document, includeShadowDOM = true) => {
  const report = {
    results: [],
    elementsChecked: 0,
    validCount: 0,
    invalidCount: 0,
    missingTargets: [],
    shadowBoundaryCrossings: []
  };
  const selector = ARIA_ID_REFERENCE_ATTRIBUTES.map(
    (attr) => `[${attr}]`
  ).join(", ");
  const elements = includeShadowDOM ? querySelectorAllWithShadow(selector, root) : Array.from(
    (root instanceof Document ? root : root).querySelectorAll(selector)
  );
  const isOuterPass = activeRootIndexes === null;
  if (isOuterPass) {
    activeRootIndexes = /* @__PURE__ */ new WeakMap();
  }
  try {
    for (const element of elements) {
      report.elementsChecked++;
      const elementResults = validateElementARIAReferences(element);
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
var validateAriaLabelledby = (element) => {
  const labelledby = element.getAttribute("aria-labelledby");
  if (!labelledby) {
    return { isValid: false, text: "", missingIds: [] };
  }
  const ids = labelledby.trim().split(/\s+/).filter((id) => id.length > 0);
  const textParts = [];
  const missingIds = [];
  for (const id of ids) {
    const referencedElement = findReachableElementById(
      id,
      element
    );
    if (referencedElement) {
      const text = referencedElement.textContent?.trim() || "";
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
    missingIds
  };
};
var validateAriaDescribedby = (element) => {
  const describedby = element.getAttribute("aria-describedby");
  if (!describedby) {
    return { isValid: false, text: "", missingIds: [] };
  }
  const ids = describedby.trim().split(/\s+/).filter((id) => id.length > 0);
  const textParts = [];
  const missingIds = [];
  for (const id of ids) {
    const referencedElement = findReachableElementById(
      id,
      element
    );
    if (referencedElement) {
      const text = referencedElement.textContent?.trim() || "";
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
    missingIds
  };
};
var repairARIAReference = (element, attribute) => {
  const validation = validateARIAReference(
    element,
    attribute
  );
  if (validation.isValid) {
    return element.getAttribute(attribute);
  }
  if (validation.foundIds.length === 0) {
    element.removeAttribute(attribute);
    return null;
  }
  const repairedValue = validation.foundIds.join(" ");
  element.setAttribute(attribute, repairedValue);
  return repairedValue;
};
var repairElementARIAReferences = (element) => {
  const repairedAttributes = [];
  for (const attr of ARIA_ID_REFERENCE_ATTRIBUTES) {
    if (element.hasAttribute(attr)) {
      const originalValue = element.getAttribute(attr);
      const repairedValue = repairARIAReference(element, attr);
      if (repairedValue !== originalValue) {
        repairedAttributes.push(attr);
      }
    }
  }
  return repairedAttributes;
};
var findUnknownARIAAttributes = (root = document, includeShadowDOM = true) => {
  const elements = includeShadowDOM ? querySelectorAllWithShadow("*", root) : Array.from(root.querySelectorAll("*"));
  const unknown = [];
  for (const element of elements) {
    for (const name of element.getAttributeNames()) {
      if (name.startsWith("aria-") && !ARIA_ATTRIBUTES.has(name)) {
        unknown.push({ element, attribute: name });
      }
    }
  }
  return unknown;
};

// src/rules/focus-style.ts
var LONGHANDS = [
  ["outlineWidth", "outline-width"],
  ["outlineStyle", "outline-style"],
  ["outlineColor", "outline-color"],
  ["outlineOffset", "outline-offset"],
  ["boxShadow", "box-shadow"]
];
var OUTLINE_STYLES = /* @__PURE__ */ new Set([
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
  "outset"
]);
var OUTLINE_WIDTH_KEYWORDS = {
  thin: "1px",
  medium: "3px",
  thick: "5px"
};
var FOCUS_PSEUDO_ONCE = /:focus(?:-visible)?(?![-\w])/;
var COMBINATOR_CHARS = /* @__PURE__ */ new Set([">", "+", "~"]);
var isCompoundBoundary = (char) => COMBINATOR_CHARS.has(char) || char.trim() === "";
var lastCompoundOf = (selector) => {
  let start = selector.length;
  while (start > 0 && !isCompoundBoundary(selector[start - 1])) start -= 1;
  return selector.slice(start);
};
var hasFocusInLastCompound = (selector) => FOCUS_PSEUDO_ONCE.test(lastCompoundOf(selector));
var FOCUS_PSEUDO = /:focus(?:-visible)?(?![-\w])/g;
var splitSelectorList = (selectorText) => {
  const selectors = [];
  let depth = 0;
  let current = "";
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
var focusSelectorMatches = (element, selector) => {
  if (!hasFocusInLastCompound(selector)) return false;
  let unfocused = selector.replace(FOCUS_PSEUDO, "").trim();
  if (!unfocused || /[\s>+~]$/.test(unfocused)) unfocused += "*";
  try {
    return element.matches(unfocused);
  } catch {
    return false;
  }
};
var focusRuleMatches = (element, selectorText) => splitSelectorList(selectorText).some(
  (selector) => focusSelectorMatches(element, selector)
);
var tokenizeValue = (value) => {
  const tokens = [];
  let depth = 0;
  let current = "";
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
var parseOutlineShorthand = (value) => {
  const parsed = {};
  for (const token of tokenizeValue(value.trim())) {
    const lower = token.toLowerCase();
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
var collectRules = (rules) => {
  const collected = [];
  for (const rule of Array.from(rules ?? [])) {
    const media = rule.media;
    if (media?.mediaText && typeof window.matchMedia === "function" && !window.matchMedia(media.mediaText).matches) {
      continue;
    }
    if (rule.selectorText !== void 0) {
      collected.push(rule);
    }
    const nested = rule.cssRules;
    if (nested) collected.push(...collectRules(nested));
  }
  return collected;
};
var styleCacheDepth = 0;
var sheetCache = /* @__PURE__ */ new WeakMap();
var withStyleCache = (run) => {
  if (styleCacheDepth === 0) sheetCache = /* @__PURE__ */ new WeakMap();
  styleCacheDepth += 1;
  try {
    return run();
  } finally {
    styleCacheDepth -= 1;
    if (styleCacheDepth === 0) sheetCache = /* @__PURE__ */ new WeakMap();
  }
};
var buildCachedRules = (rules) => collectRules(rules).map((rule) => ({
  rule,
  hasFocusPseudo: rule.selectorText.includes(":focus"),
  declaresOutline: (rule.style?.cssText ?? "").includes("outline")
}));
var cachedRulesFor = (sheet) => {
  const rules = readRules(sheet);
  if (styleCacheDepth === 0) return buildCachedRules(rules);
  const cached = sheetCache.get(sheet);
  if (cached && cached.length === (rules?.length ?? 0)) return cached.rules;
  const built = buildCachedRules(rules);
  sheetCache.set(sheet, { length: rules?.length ?? 0, rules: built });
  return built;
};
var readRules = (sheet) => {
  try {
    return sheet.cssRules;
  } catch {
    return void 0;
  }
};
var styleSheetsFor = (element) => {
  const root = element.getRootNode?.() ?? document;
  const sheets = [];
  const add = (owner) => {
    const ownSheets = owner.styleSheets ? Array.from(owner.styleSheets) : Array.from(owner.querySelectorAll("style, link[rel~='stylesheet']")).map(
      (node) => node.sheet
    ).filter((sheet) => Boolean(sheet));
    sheets.push(...ownSheets);
    sheets.push(...owner.adoptedStyleSheets ?? []);
  };
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    add(root);
  } else {
    add(element.ownerDocument ?? document);
  }
  return sheets;
};
var getFocusedStyle = (element) => {
  const computed = window.getComputedStyle(element);
  const style = {
    outlineWidth: computed.outlineWidth,
    outlineStyle: computed.outlineStyle,
    outlineColor: computed.outlineColor,
    outlineOffset: computed.outlineOffset,
    boxShadow: computed.boxShadow,
    fromFocusRule: false
  };
  const important = /* @__PURE__ */ new Set();
  const apply = (property, value, isImportant) => {
    if (!value) return;
    if (important.has(property) && !isImportant) return;
    style[property] = value;
    style.fromFocusRule = true;
    if (isImportant) important.add(property);
  };
  for (const sheet of styleSheetsFor(element)) {
    for (const { rule, hasFocusPseudo } of cachedRulesFor(sheet)) {
      if (!hasFocusPseudo || !focusRuleMatches(element, rule.selectorText)) {
        continue;
      }
      const declaration = rule.style;
      const shorthand = declaration.getPropertyValue("outline");
      if (shorthand) {
        const isImportant = declaration.getPropertyPriority("outline") === "important";
        const parsed = parseOutlineShorthand(shorthand);
        for (const [property, value] of Object.entries(parsed)) {
          apply(property, value, isImportant);
        }
      }
      for (const [property, cssName] of LONGHANDS) {
        apply(
          property,
          declaration.getPropertyValue(cssName),
          declaration.getPropertyPriority(cssName) === "important"
        );
      }
    }
  }
  const inlineStyle = element.style;
  if (inlineStyle) {
    const shorthand = inlineStyle.getPropertyValue("outline");
    if (shorthand && inlineStyle.getPropertyPriority("outline") === "important") {
      Object.assign(style, parseOutlineShorthand(shorthand));
    }
    for (const [property, cssName] of LONGHANDS) {
      const value = inlineStyle.getPropertyValue(cssName);
      if (value && inlineStyle.getPropertyPriority(cssName) === "important") {
        style[property] = value;
      }
    }
  }
  return style;
};
var OUTLINE_LONGHANDS = [
  ["outlineWidth", "outline-width"],
  ["outlineStyle", "outline-style"],
  ["outlineColor", "outline-color"]
];
var hasNegatedFocus = (selector) => selector.split(")").some((segment) => {
  const negation = segment.indexOf(":not(");
  return negation !== -1 && segment.indexOf(":focus", negation + 5) !== -1;
});
var DEFAULT_RESTORING_KEYWORDS = /* @__PURE__ */ new Set([
  "revert",
  "revert-layer"
]);
var SUPPRESSING_OUTLINE_STYLES = /* @__PURE__ */ new Set([
  "none",
  "hidden",
  "initial",
  "unset"
]);
var EMPTY_BOX_SHADOWS = /* @__PURE__ */ new Set([
  "none",
  "initial",
  "unset"
]);
var REPLACEMENT_PROPERTY = /^(?:border(?!-(?:radius|collapse|spacing|image)|-[a-z-]+-radius)|background|text-decoration)/;
var selectorMatches = (element, selector) => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};
var RELATED_FOCUS_PSEUDO = /:focus(?:-visible|-within)?(?![-\w])/;
var RELATED_FOCUS_PSEUDOS = /:focus(?:-visible|-within)?(?![-\w])/g;
var FOCUS_WITHIN_PSEUDO = /:focus-within(?![-\w])/;
var LEGACY_TRAILING_PSEUDO_ELEMENTS = /* @__PURE__ */ new Set([
  "before",
  "after",
  "first-line",
  "first-letter"
]);
var NAME_CHAR = /^[\w-]$/;
var stripTrailingPseudoElement = (selector) => {
  let end = selector.length;
  if (selector.endsWith(")")) {
    const open = selector.lastIndexOf("(");
    if (open <= 0) return selector;
    end = open;
  }
  let start = end;
  while (start > 0 && NAME_CHAR.test(selector[start - 1])) start -= 1;
  if (start === end) return selector;
  if (selector.slice(start - 2, start) === "::") {
    return selector.slice(0, start - 2);
  }
  const isLegacy = end === selector.length && selector[start - 1] === ":" && LEGACY_TRAILING_PSEUDO_ELEMENTS.has(
    selector.slice(start, end).toLowerCase()
  );
  return isLegacy ? selector.slice(0, start - 1) : selector;
};
var SPECIFICITY_ID = 1e6;
var SPECIFICITY_CLASS = 1e3;
var SELECTOR_LIST_PSEUDOS = /* @__PURE__ */ new Set([
  "is",
  "not",
  "has",
  "matches",
  "-webkit-any",
  "-moz-any"
]);
var LEGACY_PSEUDO_ELEMENTS = /* @__PURE__ */ new Set([
  "before",
  "after",
  "first-line",
  "first-letter"
]);
var splitCompounds = (selector) => {
  const compounds = [];
  const combinators = [];
  let depth = 0;
  let current = "";
  let pending = "";
  for (const char of selector.trim()) {
    if (char === "(" || char === "[") depth++;
    if (char === ")" || char === "]") depth = Math.max(0, depth - 1);
    const isCombinator = depth === 0 && (/\s/.test(char) || ">+~".includes(char));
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
var readBalanced = (text, start) => {
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === "(") depth++;
    if (text[index] === ")") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return text.length - 1;
};
var getSpecificity = (selector) => {
  let specificity = 0;
  let index = 0;
  let atCompoundStart = true;
  while (index < selector.length) {
    const char = selector[index];
    const rest = selector.slice(index);
    if (char === "#" || char === ".") {
      const name = /^.[^\s>+~#.:[\]()]*/.exec(rest)?.[0] ?? char;
      specificity += char === "#" ? SPECIFICITY_ID : SPECIFICITY_CLASS;
      index += name.length;
      atCompoundStart = false;
    } else if (char === "[") {
      const end = selector.indexOf("]", index);
      specificity += SPECIFICITY_CLASS;
      index = end === -1 ? selector.length : end + 1;
      atCompoundStart = false;
    } else if (char === ":") {
      const isElement = selector[index + 1] === ":";
      const nameStart = index + (isElement ? 2 : 1);
      const name = (/^[\w-]*/.exec(selector.slice(nameStart))?.[0] ?? "").toLowerCase();
      index = nameStart + name.length;
      let argument = null;
      if (selector[index] === "(") {
        const end = readBalanced(selector, index);
        argument = selector.slice(index + 1, end);
        index = end + 1;
      }
      if (isElement || LEGACY_PSEUDO_ELEMENTS.has(name)) {
        specificity += 1;
      } else if (argument !== null && SELECTOR_LIST_PSEUDOS.has(name)) {
        specificity += Math.max(
          0,
          ...splitSelectorList(argument).map(getSpecificity)
        );
      } else if (name !== "where") {
        specificity += SPECIFICITY_CLASS;
      }
      atCompoundStart = false;
    } else if (/[\s>+~]/.test(char)) {
      index++;
      atCompoundStart = true;
    } else {
      const name = /^[^\s>+~#.:[\]()]+/.exec(rest)?.[0] ?? char;
      if (atCompoundStart && name !== "*" && /[^\d*|]/.test(name[0])) {
        specificity += 1;
      }
      index += name.length;
      atCompoundStart = false;
    }
  }
  return specificity;
};
var stripFocusPseudos = (compound) => compound.replace(RELATED_FOCUS_PSEUDOS, "") || "*";
var followCombinator = (origin, combinator, compound) => {
  if (combinator === "+") {
    const next = origin.nextElementSibling;
    return next && selectorMatches(next, compound) ? [next] : [];
  }
  if (combinator === "~") {
    const siblings = [];
    let next = origin.nextElementSibling;
    while (next) {
      if (selectorMatches(next, compound)) siblings.push(next);
      next = next.nextElementSibling;
    }
    return siblings;
  }
  if (combinator === ">") {
    return Array.from(origin.children).filter(
      (child) => selectorMatches(child, compound)
    );
  }
  try {
    return Array.from(origin.querySelectorAll(compound));
  } catch {
    return [];
  }
};
var relatedFocusSelectorMatches = (element, selector) => {
  const parts = splitCompounds(
    stripTrailingPseudoElement(selector.trim())
  );
  let focusIndex = -1;
  parts.compounds.forEach((compound, index) => {
    if (RELATED_FOCUS_PSEUDO.test(compound)) focusIndex = index;
  });
  if (focusIndex === -1) return false;
  let prefix = "";
  for (let index = 0; index <= focusIndex; index++) {
    const combinator = index === 0 ? "" : parts.combinators[index - 1];
    prefix += `${combinator === " " ? " " : ` ${combinator} `}${stripFocusPseudos(parts.compounds[index])}`;
  }
  prefix = prefix.trim();
  let subjects = [];
  if (FOCUS_WITHIN_PSEUDO.test(parts.compounds[focusIndex])) {
    let ancestor = element;
    while (ancestor) {
      if (selectorMatches(ancestor, prefix)) subjects.push(ancestor);
      ancestor = ancestor.parentElement;
    }
  } else if (selectorMatches(element, prefix)) {
    subjects.push(element);
  }
  for (let index = focusIndex + 1; index < parts.compounds.length && subjects.length > 0; index++) {
    const compound = stripFocusPseudos(parts.compounds[index]);
    const combinator = parts.combinators[index - 1];
    subjects = subjects.flatMap(
      (subject) => followCombinator(subject, combinator, compound)
    );
  }
  return subjects.length > 0;
};
var hasUnresolvedOutlineStyle = (shorthand) => shorthand.toLowerCase().includes("var(") && !tokenizeValue(shorthand).some(
  (token) => OUTLINE_STYLES.has(token.toLowerCase())
);
var declaresVisibleOutline = (declaration) => {
  const shorthand = declaration.getPropertyValue("outline").trim().toLowerCase();
  const style = declaration.getPropertyValue("outline-style").trim().toLowerCase() || (hasUnresolvedOutlineStyle(shorthand) ? "auto" : parseOutlineShorthand(shorthand).outlineStyle ?? "");
  const width = declaration.getPropertyValue("outline-width").trim().toLowerCase();
  const color = declaration.getPropertyValue("outline-color").trim().toLowerCase();
  return style !== "" && !SUPPRESSING_OUTLINE_STYLES.has(style) && parseFloat(width) !== 0 && color !== "transparent" && !/(?:^|\s)(?:0[a-z%]*|transparent)(?:\s|$)/.test(shorthand);
};
var declaresReplacement = (declaration, ignoreBoxShadow = false) => {
  const boxShadow = declaration.getPropertyValue("box-shadow").trim().toLowerCase();
  if (!ignoreBoxShadow && boxShadow && !EMPTY_BOX_SHADOWS.has(boxShadow)) {
    return true;
  }
  for (let index = 0; index < declaration.length; index++) {
    if (REPLACEMENT_PROPERTY.test(declaration.item(index).toLowerCase())) {
      return true;
    }
  }
  return false;
};
var getFocusIndicatorState = (element) => {
  const outline = {};
  const important = /* @__PURE__ */ new Set();
  let hasReplacement = false;
  const apply = (property, value, isImportant) => {
    if (!value) return;
    if (important.has(property) && !isImportant) return;
    outline[property] = value.trim().toLowerCase();
    if (isImportant) important.add(property);
  };
  const applyDeclaration = (declaration) => {
    const shorthand = declaration.getPropertyValue("outline").trim();
    if (shorthand) {
      const isImportant = declaration.getPropertyPriority("outline") === "important" || declaration.getPropertyPriority("outline-style") === "important";
      if (DEFAULT_RESTORING_KEYWORDS.has(shorthand.toLowerCase()) || hasUnresolvedOutlineStyle(shorthand)) {
        apply("outlineStyle", "auto", isImportant);
        apply("outlineWidth", "medium", isImportant);
        apply("outlineColor", "currentcolor", isImportant);
      } else {
        const parsed = parseOutlineShorthand(shorthand);
        for (const [property] of OUTLINE_LONGHANDS) {
          apply(property, parsed[property], isImportant);
        }
      }
    }
    for (const [property, cssName] of OUTLINE_LONGHANDS) {
      const value = declaration.getPropertyValue(cssName).trim();
      apply(
        property,
        (DEFAULT_RESTORING_KEYWORDS.has(value.toLowerCase()) || value.toLowerCase().includes("var(")) && property === "outlineStyle" ? "auto" : value,
        declaration.getPropertyPriority(cssName) === "important"
      );
    }
  };
  const matched = [];
  const inlineStyle = element.style;
  const inlineRemovesBoxShadow = inlineStyle !== void 0 && inlineStyle.getPropertyPriority("box-shadow") === "important" && EMPTY_BOX_SHADOWS.has(
    inlineStyle.getPropertyValue("box-shadow").trim().toLowerCase()
  );
  for (const sheet of styleSheetsFor(element)) {
    for (const { rule, hasFocusPseudo, declaresOutline } of cachedRulesFor(
      sheet
    )) {
      if (!hasFocusPseudo && !declaresOutline) continue;
      const selectors = splitSelectorList(rule.selectorText).filter(
        (selector) => !hasNegatedFocus(selector)
      );
      const focusSelectors = selectors.filter(
        (selector) => focusSelectorMatches(element, selector)
      );
      const baseSelectors = selectors.filter(
        (selector) => !RELATED_FOCUS_PSEUDO.test(selector) && selectorMatches(element, selector)
      );
      const applying = [...focusSelectors, ...baseSelectors];
      if (applying.length > 0) {
        matched.push({
          declaration: rule.style,
          specificity: Math.max(...applying.map(getSpecificity)),
          order: matched.length
        });
      }
      if (focusSelectors.length > 0) {
        if (declaresReplacement(rule.style, inlineRemovesBoxShadow)) {
          hasReplacement = true;
        }
      } else if ((declaresReplacement(rule.style) || declaresVisibleOutline(rule.style)) && selectors.some(
        (selector) => relatedFocusSelectorMatches(element, selector)
      )) {
        hasReplacement = true;
      }
    }
  }
  matched.sort(
    (left, right) => left.specificity - right.specificity || left.order - right.order
  );
  for (const entry of matched) applyDeclaration(entry.declaration);
  if (inlineStyle) applyDeclaration(inlineStyle);
  const outlineSuppressed = SUPPRESSING_OUTLINE_STYLES.has(outline.outlineStyle ?? "") || parseFloat(outline.outlineWidth ?? "") === 0 || outline.outlineColor === "transparent";
  return { outlineSuppressed, hasReplacement };
};

// src/rules/wcag22.ts
var checkTargetSize = (element) => {
  const minSize = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const rect = element.getBoundingClientRect();
  const computedStyle = window.getComputedStyle(element);
  const width = rect.width;
  const height = rect.height;
  const area = width * height;
  const borderRadius = computedStyle.borderRadius;
  const isCircular = borderRadius === "50%" || parseFloat(borderRadius) >= Math.min(width, height) / 2;
  const meetsWidth = width >= minSize;
  const meetsHeight = height >= minSize;
  const passesSize = meetsWidth && meetsHeight;
  const { spacing, clearsNeighbours } = passesSize ? { spacing: minSize, clearsNeighbours: true } : measureTargetSpacing(element);
  const hasAdequateSpacing = !passesSize && clearsNeighbours;
  const isInline = isInlineTarget(element);
  const passed = passesSize || hasAdequateSpacing || isInline;
  return {
    passed,
    element,
    criterion: "Target Size (Minimum)",
    wcagGuideline: "2.5.8",
    wcagLevel: "AA",
    message: passed ? `Target size meets WCAG 2.2 requirements (${width.toFixed(1)}x${height.toFixed(1)}px)` : `Target size (${width.toFixed(1)}x${height.toFixed(1)}px) is smaller than the required ${minSize}x${minSize}px`,
    recommendation: passed ? void 0 : `Increase the target size to at least ${minSize}x${minSize} CSS pixels, or ensure adequate spacing around the target.`,
    measurements: {
      width,
      height,
      minRequired: minSize,
      area,
      isCircular,
      spacing
    }
  };
};
var TARGET_NEIGHBOUR_SELECTOR = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [tabindex]:not([tabindex="-1"])';
var distanceToRect = (x, y, rect) => Math.hypot(
  Math.max(rect.left - x, 0, x - rect.right),
  Math.max(rect.top - y, 0, y - rect.bottom)
);
var measureTargetSpacing = (element) => {
  const minSize = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const radius = minSize / 2;
  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  let minSpacing = Infinity;
  let clearsNeighbours = true;
  const root = element.getRootNode?.() ?? document;
  const scope = typeof root.querySelectorAll === "function" ? root : document;
  let neighbours = scanCacheDepth > 0 ? neighbourCache.get(scope) : void 0;
  if (!neighbours) {
    neighbours = Array.from(scope.querySelectorAll(TARGET_NEIGHBOUR_SELECTOR));
    if (scanCacheDepth > 0) neighbourCache.set(scope, neighbours);
  }
  for (const sibling of neighbours) {
    if (sibling === element) continue;
    if (sibling.contains(element) || element.contains(sibling)) continue;
    if (!isElementRendered(sibling)) continue;
    const siblingRect = sibling.getBoundingClientRect();
    const horizontalGap = Math.max(
      siblingRect.left - rect.right,
      rect.left - siblingRect.right,
      0
    );
    const verticalGap = Math.max(
      siblingRect.top - rect.bottom,
      rect.top - siblingRect.bottom,
      0
    );
    minSpacing = Math.min(minSpacing, Math.hypot(horizontalGap, verticalGap));
    if (distanceToRect(centerX, centerY, siblingRect) < radius) {
      clearsNeighbours = false;
      continue;
    }
    const siblingIsUndersized = siblingRect.width < minSize || siblingRect.height < minSize;
    if (siblingIsUndersized) {
      const siblingCenterX = siblingRect.left + siblingRect.width / 2;
      const siblingCenterY = siblingRect.top + siblingRect.height / 2;
      if (Math.hypot(siblingCenterX - centerX, siblingCenterY - centerY) < minSize) {
        clearsNeighbours = false;
      }
    }
  }
  return {
    spacing: minSpacing === Infinity ? minSize : minSpacing,
    clearsNeighbours
  };
};
var INLINE_DISPLAYS = /* @__PURE__ */ new Set([
  "inline",
  "inline-block"
]);
var isInlineLevel = (element) => INLINE_DISPLAYS.has(window.getComputedStyle(element).display);
var isSentenceText = (node) => {
  if (!node) return false;
  if (node.nodeType === 3) {
    return /[\p{L}\p{N}]/u.test(node.textContent ?? "");
  }
  if (node.nodeType !== 1) return false;
  const element = node;
  if (!isInlineLevel(element)) return false;
  if (element.matches(TARGET_NEIGHBOUR_SELECTOR) || element.querySelector(TARGET_NEIGHBOUR_SELECTOR)) {
    return false;
  }
  return /[\p{L}\p{N}]/u.test(element.textContent ?? "");
};
var isBlankText = (node) => node.nodeType === 3 && !(node.textContent ?? "").trim();
var adjacentSentenceText = (node, direction) => {
  let sibling = node[direction];
  while (sibling && isBlankText(sibling)) sibling = sibling[direction];
  if (!sibling || sibling.tagName === "BR") return false;
  return isSentenceText(sibling);
};
var isInlineTarget = (element) => {
  if (!isInlineLevel(element)) return false;
  let node = element;
  while (node) {
    if (adjacentSentenceText(node, "previousSibling") || adjacentSentenceText(node, "nextSibling")) {
      return true;
    }
    const parent = node.parentElement;
    if (!parent || !isInlineLevel(parent)) return false;
    node = parent;
  }
  return false;
};
var cssLengthToPx = (value, element) => {
  const amount = parseFloat(value);
  if (!Number.isFinite(amount)) return 0;
  const unit = value.trim().replace(/^[+-]?[\d.]+(?:e[+-]?\d+)?/i, "");
  if (unit === "em") {
    return amount * (parseFloat(window.getComputedStyle(element).fontSize) || 16);
  }
  if (unit === "rem") {
    const rootElement = element.ownerDocument?.documentElement;
    const rootSize = rootElement ? parseFloat(window.getComputedStyle(rootElement).fontSize) : NaN;
    return amount * (rootSize || 16);
  }
  if (unit === "pt") return amount * 4 / 3;
  return amount;
};
var checkFocusAppearance = (element) => {
  const focusedStyle = getFocusedStyle(element);
  const rect = element.getBoundingClientRect();
  const outlineWidth = cssLengthToPx(
    focusedStyle.outlineWidth,
    element
  );
  const outlineOffset = cssLengthToPx(
    focusedStyle.outlineOffset,
    element
  );
  const outlineStyle = focusedStyle.outlineStyle;
  const outlineColor = focusedStyle.outlineColor;
  const perimeter = 2 * (rect.width + rect.height);
  const minThickness = AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX;
  const minArea = perimeter * minThickness;
  const focusIndicatorArea = outlineWidth > 0 ? perimeter * outlineWidth : 0;
  let contrastRatio = 0;
  if (outlineColor && outlineColor !== "transparent") {
    const bgColor = getEffectiveBackgroundColorOfElement(element);
    const outlineRgba = blendColors(
      parseCssColorString(outlineColor),
      bgColor
    );
    contrastRatio = getContrastRatioBetweenColors(outlineRgba, bgColor);
  }
  const boxShadow = focusedStyle.boxShadow;
  const hasBoxShadowIndicator = Boolean(boxShadow) && !/(?:^|\s)none$/i.test(boxShadow.trim());
  const meetsMinArea = focusIndicatorArea >= minArea || outlineWidth >= minThickness || hasBoxShadowIndicator;
  const meetsContrast = contrastRatio >= AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST;
  const hasFocusIndicator = outlineStyle !== "none" && outlineWidth > 0 || hasBoxShadowIndicator;
  const passed = hasFocusIndicator && meetsMinArea && meetsContrast;
  return {
    passed,
    element,
    criterion: "Focus Appearance",
    wcagGuideline: "2.4.13",
    wcagLevel: "AAA",
    message: passed ? "Focus indicator meets WCAG 2.2 requirements" : hasFocusIndicator ? `Focus indicator may not meet WCAG 2.2 requirements (contrast: ${contrastRatio.toFixed(2)}:1, outline: ${outlineWidth}px)` : "No visible focus indicator detected",
    recommendation: passed ? void 0 : !hasFocusIndicator ? "Add a visible focus indicator using outline or box-shadow. The indicator should be at least 2px thick with 3:1 contrast." : !meetsContrast ? `Increase focus indicator contrast to at least 3:1 (current: ${contrastRatio.toFixed(2)}:1)` : "Increase focus indicator thickness to at least 2 CSS pixels.",
    measurements: {
      outlineWidth,
      outlineOffset,
      contrastRatio,
      focusIndicatorArea,
      perimeter,
      meetsMinArea,
      meetsContrast
    }
  };
};
var checkFocusVisible = (element) => {
  const state = getFocusIndicatorState(element);
  const passed = !state.outlineSuppressed || state.hasReplacement;
  return {
    passed,
    element,
    criterion: "Focus Visible",
    wcagGuideline: "2.4.7",
    wcagLevel: "AA",
    message: passed ? state.outlineSuppressed ? "Focus outline is removed, but a :focus or :focus-visible rule adds another indicator" : "Focus indicator is not removed by the page styles" : "Focus indicator is removed: the outline is suppressed and no :focus or :focus-visible rule adds another indicator",
    recommendation: passed ? void 0 : "Remove the outline suppression, or add a :focus-visible rule with a visible outline, box-shadow, border, background or text-decoration change."
  };
};
var FOCUS_FIX_STYLE_ID = "ar-focus-appearance-fix";
var FOCUS_FIX_ATTRIBUTE = "data-ar-focus-fix";
var FOCUS_VARIANT_DEFAULT = "true";
var FOCUS_VARIANT_LIGHT = "light";
var FOCUS_VARIANT_DARK = "dark";
var FOCUS_VARIANT_COLORS = [
  [FOCUS_VARIANT_DEFAULT, "#0056b3"],
  [FOCUS_VARIANT_LIGHT, "#ffffff"],
  [FOCUS_VARIANT_DARK, "#000000"]
];
var pickFocusVariant = (element) => {
  const background = getEffectiveBackgroundColorOfElement(element);
  let best = FOCUS_VARIANT_DEFAULT;
  let bestRatio = 0;
  for (const [variant, color] of FOCUS_VARIANT_COLORS) {
    const ratio = getContrastRatioBetweenColors(
      parseCssColorString(color),
      background
    );
    if (ratio >= AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST) return variant;
    if (ratio > bestRatio) {
      best = variant;
      bestRatio = ratio;
    }
  }
  return best;
};
var SHADOW_ROOT_NODE_TYPE = 11;
var applyTargetSizeFix = (element) => {
  const captured = captureElementFix(element, () => autoFixTargetSize(element));
  if (!captured.result) return null;
  if (!checkTargetSize(element).passed) {
    revertElementChanges(element, captured.changes);
    return null;
  }
  return captured.changes;
};
var getFocusFixScope = (element) => {
  const ownerDocument = element.ownerDocument ?? document;
  const rootNode = element.getRootNode?.() ?? ownerDocument;
  const inShadowRoot = rootNode.nodeType === SHADOW_ROOT_NODE_TYPE && "host" in rootNode;
  if (inShadowRoot) {
    return {
      root: rootNode,
      styleParent: rootNode,
      inShadowRoot
    };
  }
  return {
    root: ownerDocument,
    styleParent: ownerDocument.head ?? ownerDocument.documentElement,
    inShadowRoot
  };
};
var findFocusFixStyle = (scope) => scope.root.querySelector(`#${FOCUS_FIX_STYLE_ID}`);
var ensureFocusFixStyle = (element, scope) => {
  if (findFocusFixStyle(scope)) return null;
  const style = (element.ownerDocument ?? document).createElement("style");
  style.id = FOCUS_FIX_STYLE_ID;
  style.textContent = `
        [${FOCUS_FIX_ATTRIBUTE}]:focus-visible {
          outline: 3px solid #0056b3 !important;
          outline-offset: 2px !important;
          box-shadow: 0 0 0 4px rgba(0, 86, 179, 0.25) !important;
        }
        [${FOCUS_FIX_ATTRIBUTE}="${FOCUS_VARIANT_LIGHT}"]:focus-visible {
          outline-color: #ffffff !important;
          box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.35) !important;
        }
        [${FOCUS_FIX_ATTRIBUTE}="${FOCUS_VARIANT_DARK}"]:focus-visible {
          outline-color: #000000 !important;
          box-shadow: 0 0 0 4px rgba(0, 0, 0, 0.35) !important;
        }
      `;
  scope.styleParent.appendChild(style);
  return style;
};
var applyFocusAppearanceFix = (element) => {
  try {
    const scope = getFocusFixScope(element);
    const captured = captureElementFix(element, () => {
      element.setAttribute(FOCUS_FIX_ATTRIBUTE, pickFocusVariant(element));
      return ensureFocusFixStyle(element, scope);
    });
    return { scope, changes: captured.changes, addedStyle: captured.result };
  } catch {
    return null;
  }
};
var autoFixTargetSize = (element) => {
  const checkResult = checkTargetSize(element);
  if (checkResult.passed) return false;
  const htmlElement = element;
  const minSize = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const measurements = checkResult.measurements;
  if (!measurements) return false;
  try {
    if (window.getComputedStyle(htmlElement).display === "inline") {
      htmlElement.style.display = "inline-block";
    }
    if (measurements.width < minSize) {
      htmlElement.style.minWidth = `${minSize}px`;
    }
    if (measurements.height < minSize) {
      htmlElement.style.minHeight = `${minSize}px`;
    }
    return true;
  } catch {
    return false;
  }
};
var autoFixFocusAppearance = (element) => {
  return applyFocusAppearanceFix(element) !== null;
};
var verifyFocusFix = (result) => {
  if (result.wcagGuideline === "2.4.7") {
    return checkFocusVisible(result.element).passed;
  }
  if (result.wcagGuideline === "2.4.13") {
    return checkFocusAppearance(result.element).passed;
  }
  return false;
};
var settleFocusFixes = (results, applied) => {
  const verified = /* @__PURE__ */ new Map();
  for (const result of results) {
    if (result.passed || result.isAutofixed) continue;
    if (!applied.has(result.element) || !verifyFocusFix(result)) continue;
    const forElement = verified.get(result.element) ?? [];
    forElement.push(result);
    verified.set(result.element, forElement);
  }
  const addedStyles = /* @__PURE__ */ new Map();
  for (const [element, application] of applied) {
    if (application.addedStyle) {
      addedStyles.set(application.scope.root, application);
    }
    if (!verified.has(element)) {
      revertElementChanges(element, application.changes);
    }
  }
  const styleRecorded = /* @__PURE__ */ new Set();
  for (const [element, fixedResults] of verified) {
    const application = applied.get(
      element
    );
    const root = application.scope.root;
    const changes = [...application.changes];
    if (addedStyles.has(root) && !styleRecorded.has(root)) {
      styleRecorded.add(root);
      changes.push({
        kind: "other",
        name: `style#${FOCUS_FIX_STYLE_ID}`,
        before: null,
        after: application.scope.inShadowRoot ? "added to the shadow root of the element" : "added to document head"
      });
    }
    for (const result of fixedResults) {
      result.isAutofixed = true;
      result.fix = cloneAutoFixRecord({
        description: "Marked the element so the injected :focus-visible rule gives it a visible focus indicator.",
        changes
      });
    }
  }
  for (const [root, application] of addedStyles) {
    if (!styleRecorded.has(root)) {
      application.addedStyle?.remove();
    }
  }
};
var applyWCAG22Fixes = (results, options) => {
  const includeAAA = options.includeAAA ?? true;
  const targetSize = options.targetSize ?? true;
  const isOpen = (result) => !result.passed && !result.isAutofixed;
  const applied = /* @__PURE__ */ new Map();
  for (const result of results) {
    if (!isOpen(result) || applied.has(result.element)) continue;
    const wantsFocusFix = result.wcagGuideline === "2.4.7" || result.wcagGuideline === "2.4.13" && includeAAA;
    if (!wantsFocusFix) continue;
    const application = applyFocusAppearanceFix(
      result.element
    );
    if (application) {
      applied.set(result.element, application);
    }
  }
  settleFocusFixes(results, applied);
  if (targetSize) {
    for (const result of results) {
      if (!isOpen(result) || result.wcagGuideline !== "2.5.8") continue;
      const sizeChanges = applyTargetSizeFix(
        result.element
      );
      if (sizeChanges) {
        result.isAutofixed = true;
        result.fix = {
          description: `Set inline styles so the target measures at least ${AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX}px in each direction.`,
          changes: sizeChanges
        };
      }
    }
  }
  return results;
};
var scanCacheDepth = 0;
var renderedCache = /* @__PURE__ */ new WeakMap();
var neighbourCache = /* @__PURE__ */ new WeakMap();
var withScanCache = (run) => {
  if (scanCacheDepth === 0) {
    renderedCache = /* @__PURE__ */ new WeakMap();
    neighbourCache = /* @__PURE__ */ new WeakMap();
  }
  scanCacheDepth += 1;
  try {
    return run();
  } finally {
    scanCacheDepth -= 1;
    if (scanCacheDepth === 0) {
      renderedCache = /* @__PURE__ */ new WeakMap();
      neighbourCache = /* @__PURE__ */ new WeakMap();
    }
  }
};
var isElementRendered = (element) => {
  if (scanCacheDepth > 0) {
    const known = renderedCache.get(element);
    if (known !== void 0) return known;
    const rendered = computeElementRendered(element);
    renderedCache.set(element, rendered);
    return rendered;
  }
  return computeElementRendered(element);
};
var computeElementRendered = (element) => {
  const ownStyle = window.getComputedStyle(element);
  if (ownStyle.visibility === "hidden" || ownStyle.visibility === "collapse") {
    return false;
  }
  let node = element;
  while (node) {
    if (window.getComputedStyle(node).display === "none") {
      return false;
    }
    if (node.parentElement) {
      node = node.parentElement;
    } else {
      const rootNode = node.getRootNode();
      node = typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot ? rootNode.host : null;
    }
  }
  return true;
};
var collectWCAG22Results = (root, includeShadowDOM) => {
  const results = [];
  const interactiveSelector = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [tabindex]:not([tabindex="-1"])';
  const elements = includeShadowDOM ? querySelectorAllWithShadow(interactiveSelector, root) : Array.from(
    (root instanceof Document ? root : root).querySelectorAll(
      interactiveSelector
    )
  );
  for (const element of elements) {
    if (!isElementRendered(element)) {
      continue;
    }
    results.push(checkTargetSize(element));
    results.push(checkFocusVisible(element));
    results.push(checkFocusAppearance(element));
  }
  return results;
};
var getWCAG22Summary = (results) => {
  const targetSizeResults = results.filter(
    (r) => r.wcagGuideline === "2.5.8"
  );
  const focusAppearanceResults = results.filter(
    (r) => r.wcagGuideline === "2.4.13"
  );
  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed).length,
    targetSizeIssues: targetSizeResults.filter(
      (r) => !r.passed
    ).length,
    focusVisibleIssues: results.filter(
      (r) => r.wcagGuideline === "2.4.7" && !r.passed
    ).length,
    focusAppearanceIssues: focusAppearanceResults.filter(
      (r) => !r.passed
    ).length
  };
};
var WCAG_PRINCIPLES = {
  "1": "Perceivable",
  "2": "Operable",
  "3": "Understandable",
  "4": "Robust"
};
var convertToAccessibilityIssues = (results) => {
  return results.filter((result) => !result.passed).map(
    (result) => ({
      severity: result.wcagLevel === "AAA" ? "Minor" : "Moderate",
      message: result.message,
      element: result.element,
      recommendation: result.recommendation,
      wcagPrinciple: WCAG_PRINCIPLES[result.wcagGuideline.charAt(0)] ?? "Operable",
      wcagGuideline: result.wcagGuideline,
      wcagLevel: result.wcagLevel,
      isAutofixed: result.isAutofixed || false,
      ...result.fix ? { fix: cloneAutoFixRecord(result.fix) } : {},
      timestamp: Date.now()
    })
  );
};
var autoFixWCAG22Results = (results, options = {}) => withStyleCache(() => applyWCAG22Fixes(results, options));
var runWCAG22Checks = (root = document, includeShadowDOM = true) => withScanCache(
  () => withStyleCache(
    () => collectWCAG22Results(root, includeShadowDOM)
  )
);

// src/core/aria-autofix.ts
var isSingleToken = (value) => /^\S+$/.test(value);
var autoFixARIAReference = (result) => {
  if (result.unreachableIds.length > 0) return null;
  const targets = [];
  for (const id of result.missingIds) {
    if (!Object.prototype.hasOwnProperty.call(result.suggestions, id)) {
      return null;
    }
    const suggestion = result.suggestions[id];
    if (suggestion.id || !isSingleToken(id)) return null;
    if (targets.some(
      ([, element]) => element === suggestion
    )) {
      return null;
    }
    targets.push([id, suggestion]);
  }
  if (targets.length === 0) return null;
  const changes = [];
  for (const [id, element] of targets) {
    changes.push(
      ...captureElementFix(element, () => {
        element.setAttribute("id", id);
      }).changes
    );
  }
  const check = validateARIAReference(
    result.element,
    result.attribute
  );
  if (!check.isValid) {
    for (const [, element] of targets) element.removeAttribute("id");
    return null;
  }
  return {
    description: `Gave the element that ${result.attribute} most likely meant the id it points to.`,
    changes
  };
};
var editDistanceAtMostOne = (a, b) => {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  const [longer, shorter] = a.length > b.length ? [a, b] : [b, a];
  return longer.slice(i + 1) === shorter.slice(i);
};
var findARIAAttributeCorrection = (element, name) => {
  const matches = [];
  for (const known of ARIA_ATTRIBUTES) {
    if (editDistanceAtMostOne(name, known)) matches.push(known);
  }
  if (matches.length !== 1) return null;
  return element.hasAttribute(matches[0]) ? null : matches[0];
};
var autoFixUnknownARIAAttribute = (element, name) => {
  const correct = findARIAAttributeCorrection(element, name);
  if (!correct) return null;
  const value = element.getAttribute(name) ?? "";
  const { changes } = captureElementFix(element, () => {
    element.setAttribute(correct, value);
    element.removeAttribute(name);
  });
  return {
    description: `Renamed the misspelled attribute ${name} to ${correct}.`,
    changes
  };
};

// src/core/scanner.ts
var defaultOptions = {
  includeShadowDOM: true,
  autoFix: true,
  autoFixAAA: true,
  autoFixTargetSize: true,
  logResults: true,
  maxShadowDepth: 10,
  mutationDebounceMs: AR_CONFIG.MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS
};
var MUTATION_OBSERVER_OPTIONS = {
  attributes: true,
  childList: true,
  subtree: true,
  characterData: true,
  attributeFilter: [
    "style",
    "class",
    "alt",
    "href",
    "role",
    "tabindex",
    "aria-hidden",
    "aria-label",
    "aria-expanded",
    ...ARIA_ID_REFERENCE_ATTRIBUTES,
    "id",
    "for",
    "value",
    "src",
    "lang",
    "title"
  ]
};
var SEVERITY_ORDER = [
  "Critical",
  "Moderate",
  "Minor",
  "Info"
];
var SEVERITY_COLORS = {
  Critical: "#c62828",
  Moderate: "#ef6c00",
  Minor: "#0277bd",
  Info: "#546e7a"
};
var issuesLog = [];
var createIssue = (severity, message, element, recommendation, wcagPrinciple, wcagGuideline, isAutofixed = false, wcagLevel = "A", fix) => {
  return {
    severity,
    message,
    element,
    recommendation,
    wcagPrinciple,
    wcagGuideline,
    wcagLevel,
    isAutofixed,
    ...fix ? { fix: cloneAutoFixRecord(fix) } : {},
    timestamp: Date.now()
  };
};
var cloneIssue = (issue) => {
  return issue.fix ? { ...issue, fix: cloneAutoFixRecord(issue.fix) } : { ...issue };
};
var getIssueKey = (issue) => {
  return JSON.stringify([issue.message, issue.wcagGuideline ?? ""]);
};
var compareIssues = (previous, current) => {
  const remaining = /* @__PURE__ */ new Map();
  for (const issue of previous) {
    const element = issue.element ?? null;
    let byKey = remaining.get(element);
    if (!byKey) {
      byKey = /* @__PURE__ */ new Map();
      remaining.set(element, byKey);
    }
    const key = getIssueKey(issue);
    const matching = byKey.get(key);
    if (matching) {
      matching.push(issue);
    } else {
      byKey.set(key, [issue]);
    }
  }
  const newIssues = [];
  for (const issue of current) {
    const matching = remaining.get(issue.element ?? null)?.get(getIssueKey(issue));
    if (matching && matching.length > 0) {
      matching.shift();
    } else {
      newIssues.push(issue);
    }
  }
  const resolvedIssues = [];
  for (const byKey of remaining.values()) {
    for (const matching of byKey.values()) {
      resolvedIssues.push(
        ...matching.filter(
          (issue) => !issue.isAutofixed
        )
      );
    }
  }
  return { newIssues, resolvedIssues };
};
var logIssue = (severity, message, element, recommendation, wcagPrinciple, wcagGuideline, isAutofixed = false, wcagLevel = "A", fix) => {
  const issue = createIssue(
    severity,
    message,
    element,
    recommendation,
    wcagPrinciple,
    wcagGuideline,
    isAutofixed,
    wcagLevel,
    fix
  );
  issuesLog.push(issue);
  return issue;
};
var setAttributeAndLog = (element, attr, value, severity, message, recommendation, wcagPrinciple, wcagGuideline, wcagLevel = "A") => {
  try {
    const captured = captureElementFix(element, () => {
      element.setAttribute(attr, value);
    });
    logIssue(
      severity,
      message,
      element,
      recommendation,
      wcagPrinciple,
      wcagGuideline,
      true,
      wcagLevel,
      {
        description: `Set the ${attr} attribute.`,
        changes: captured.changes
      }
    );
    return 1;
  } catch (e) {
    console.error("setAttribute Error:", element, attr, e);
    return 0;
  }
};
var toRequestedStyles = (styles) => Object.keys(styles).map((prop) => {
  const name = prop.startsWith("--") ? prop : prop.replace(
    /[A-Z]/g,
    (char) => `-${char.toLowerCase()}`
  );
  return { name, ...splitStylePriority(styles[prop]) };
});
var stylesAreInPlace = (element, requested) => {
  const probe = (element.ownerDocument ?? document).createElement(
    "span"
  );
  return requested.every((style) => {
    probe.style.setProperty(style.name, style.value, style.priority);
    const expected = probe.style.getPropertyValue(style.name);
    return expected !== "" && element.style.getPropertyValue(style.name) === expected && element.style.getPropertyPriority(style.name) === style.priority;
  });
};
var applyStylesAndLog = (element, styles, severity, message, recommendation, wcagPrinciple, wcagGuideline, wcagLevel = "A") => {
  try {
    const htmlElement = element;
    const requested = toRequestedStyles(styles);
    const captured = captureElementFix(element, () => {
      for (const style of requested) {
        htmlElement.style.setProperty(
          style.name,
          style.value,
          style.priority
        );
      }
    });
    const applied = stylesAreInPlace(htmlElement, requested);
    if (!applied) {
      revertElementChanges(element, captured.changes);
    }
    logIssue(
      severity,
      message,
      element,
      recommendation,
      wcagPrinciple,
      wcagGuideline,
      applied,
      wcagLevel,
      applied ? {
        description: "Applied inline styles.",
        changes: captured.changes
      } : void 0
    );
    return applied ? 1 : 0;
  } catch (e) {
    console.error("applyStyles Error:", element, styles, e);
    return 0;
  }
};
var clearIssues = () => {
  issuesLog = [];
};
var getIssues = () => {
  return issuesLog.map(cloneIssue);
};
var shadowAttachListeners = /* @__PURE__ */ new Set();
var attachShadowPatch = null;
var restoreAttachShadow = () => {
  if (attachShadowPatch && attachShadowPatch.prototype.attachShadow === attachShadowPatch.patched) {
    attachShadowPatch.prototype.attachShadow = attachShadowPatch.original;
  }
  attachShadowPatch = null;
};
var addShadowAttachListener = (listener) => {
  shadowAttachListeners.add(listener);
  if (typeof Element === "undefined") return;
  const prototype = Element.prototype;
  if (attachShadowPatch) {
    if (attachShadowPatch.prototype === prototype) return;
    restoreAttachShadow();
  }
  const original = prototype.attachShadow;
  if (typeof original !== "function") return;
  const patched = function(init2) {
    const shadowRoot = original.call(this, init2);
    if (init2?.mode === "open") {
      for (const notify of [...shadowAttachListeners]) {
        try {
          notify(this, shadowRoot);
        } catch (e) {
          console.error("attachShadow listener Error:", e);
        }
      }
    }
    return shadowRoot;
  };
  prototype.attachShadow = patched;
  attachShadowPatch = { prototype, original, patched };
};
var removeShadowAttachListener = (listener) => {
  shadowAttachListeners.delete(listener);
  if (shadowAttachListeners.size === 0) restoreAttachShadow();
};
var getShadowDepthWithin = (host, root) => {
  let depth = 1;
  let node = host;
  while (node) {
    if (node === root) return depth;
    if (node.parentNode) {
      node = node.parentNode;
      continue;
    }
    const owner = node.host;
    if (!owner || node.mode !== "open") return null;
    depth++;
    node = owner;
  }
  return null;
};
var collectOpenShadowRoots = (root, maxDepth) => {
  const roots = /* @__PURE__ */ new Set();
  const add = (element, depth) => {
    const shadowRoot = getShadowRoot(element);
    if (shadowRoot && depth + 1 <= maxDepth) {
      roots.add(shadowRoot);
    }
  };
  if (root instanceof Element) {
    add(root, 0);
  }
  traverseShadowDOM(root, {
    maxDepth,
    callback: (element, _shadowRoot, depth) => {
      add(element, depth);
    }
  });
  return [...roots];
};
var AccessibilityScanner = class {
  options;
  mutationObserver = null;
  observedShadowRoots = [];
  mutationDebounceTimeout = null;
  shadowAttachListener = null;
  issues = [];
  hasScanned = false;
  fixedHistory = [];
  lastScanMs = 0;
  constructor(options = {}) {
    this.options = { ...defaultOptions, ...options };
  }
  getIssues() {
    return this.issues.map(cloneIssue);
  }
  async scan(root = document) {
    return this.runScan(root, false);
  }
  async runScan(root, isRescan) {
    const startTime = performance.now();
    const collected = [];
    const report = {
      issues: [],
      newIssues: [],
      resolvedIssues: [],
      autoFixedIssues: [],
      totalIssues: 0,
      autoFixedCount: 0,
      unresolvedCount: 0,
      bySeverity: {
        Critical: [],
        Moderate: [],
        Minor: [],
        Info: []
      },
      byLevel: {
        A: [],
        AA: [],
        AAA: [],
        User: []
      },
      duration: 0,
      timestamp: Date.now()
    };
    if (this.options.includeShadowDOM) {
      report.shadowDOMInfo = traverseShadowDOM(root, {
        maxDepth: this.options.maxShadowDepth
      });
      if (report.shadowDOMInfo.shadowRootsCount > 0 && this.options.logResults && !isRescan) {
        console.log(
          `%c[Shadow DOM] Found ${report.shadowDOMInfo.shadowRootsCount} shadow root(s), max depth: ${report.shadowDOMInfo.maxDepthReached}`,
          "color: #6a1b9a"
        );
      }
    }
    report.ariaValidation = validateARIAReferences(
      root,
      this.options.includeShadowDOM
    );
    this.collectARIAReferenceIssues(report.ariaValidation, collected);
    this.collectUnknownARIAAttributes(root, report, collected);
    report.wcag22Results = runWCAG22Checks(root, this.options.includeShadowDOM);
    if (this.options.autoFix) {
      autoFixWCAG22Results(report.wcag22Results, {
        includeAAA: this.options.autoFixAAA,
        targetSize: this.options.autoFixTargetSize
      });
    }
    const wcag22Issues = convertToAccessibilityIssues(report.wcag22Results);
    for (const issue of wcag22Issues) {
      collected.push(
        createIssue(
          issue.severity,
          issue.message,
          issue.element,
          issue.recommendation,
          issue.wcagPrinciple,
          issue.wcagGuideline,
          issue.isAutofixed,
          issue.wcagLevel,
          issue.fix
        )
      );
    }
    if (this.options.logResults) {
      const summary = getWCAG22Summary(report.wcag22Results);
      const fixed = report.wcag22Results.filter(
        (r) => !r.passed && r.isAutofixed === true
      ).length;
      const open = summary.failed - fixed;
      console.log(
        `%c[WCAG 2.2] ${summary.total} element checks: ${summary.passed} passed, ${fixed} fixed, ${open} still failing`,
        open > 0 ? "color: #c62828" : "color: #2e7d32"
      );
      if (summary.targetSizeIssues > 0) {
        console.log(
          `  - Target Size (2.5.8) issues: ${summary.targetSizeIssues}`
        );
      }
      if (summary.focusVisibleIssues > 0) {
        console.log(
          `  - Focus Visible (2.4.7) issues: ${summary.focusVisibleIssues}`
        );
      }
      if (summary.focusAppearanceIssues > 0) {
        console.log(
          `  - Focus Appearance (2.4.13) issues: ${summary.focusAppearanceIssues}`
        );
      }
    }
    const changes = compareIssues(this.hasScanned ? this.issues : [], collected);
    this.issues = collected;
    this.hasScanned = true;
    issuesLog = collected.map(cloneIssue);
    const reported = /* @__PURE__ */ new Map();
    for (const issue of collected) {
      reported.set(issue, cloneIssue(issue));
    }
    report.issues = [...reported.values()];
    report.newIssues = changes.newIssues.map(
      (issue) => reported.get(issue) ?? cloneIssue(issue)
    );
    report.resolvedIssues = changes.resolvedIssues.map(cloneIssue);
    report.totalIssues = report.issues.length;
    report.autoFixedIssues = report.issues.filter(
      (i) => i.isAutofixed === true
    );
    report.autoFixedCount = report.autoFixedIssues.length;
    report.unresolvedCount = report.issues.filter(
      (i) => !i.isAutofixed
    ).length;
    for (const issue of report.issues) {
      report.bySeverity[issue.severity].push(issue);
      if (issue.wcagLevel) {
        report.byLevel[issue.wcagLevel].push(issue);
      }
    }
    this.rememberFixes(report.autoFixedIssues);
    report.duration = performance.now() - startTime;
    this.lastScanMs = report.duration;
    if (this.options.logResults) {
      if (isRescan) {
        this.logChangeReport(report);
      } else {
        this.logReport(report);
      }
    }
    return report;
  }
  rememberFixes(fixed) {
    const kept = this.fixedHistory.filter(
      (old) => !old.element || old.element.isConnected !== false && !fixed.some(
        (issue) => issue.element === old.element && issue.message === old.message
      )
    );
    this.fixedHistory = [...kept, ...fixed.map(cloneIssue)];
  }
  logReport(report) {
    console.log(
      "\n%c Accessibility Scan Report ",
      "font-size:1.3em;font-weight:bold;color:#003973;padding:5px;background:#e3f2fd;border-bottom:2px solid #003973;"
    );
    const fixedTotal = this.fixedHistory.length;
    const openTotal = report.unresolvedCount;
    console.log(
      `%cIssues Found: %c${fixedTotal + openTotal}`,
      "font-weight:bold;",
      "font-weight:normal;"
    );
    console.log(
      `%cAuto-Fixed: %c${fixedTotal}`,
      "font-weight:bold;color:green;",
      `font-weight:normal;color:${fixedTotal > 0 ? "green" : "grey"};`
    );
    console.log(
      `%cStill Open: %c${openTotal}`,
      "font-weight:bold;color:red;",
      `font-weight:normal;color:${openTotal > 0 ? "red" : "green"};`
    );
    console.log(
      `%cScan Duration: %c${report.duration.toFixed(2)}ms`,
      "font-weight:bold;",
      "font-weight:normal;"
    );
    this.logIssueGroups(report.issues);
    this.logAutoFixedGroup(this.fixedHistory);
    if (openTotal === 0) {
      console.log(
        "%cNo open issues in the checks that ran. Other WCAG criteria are not checked.",
        "color:green;font-weight:bold;font-size:1.1em;"
      );
    }
  }
  logChangeReport(report) {
    const newOpenCount = report.newIssues.filter(
      (issue) => !issue.isAutofixed
    ).length;
    const newFixedCount = report.newIssues.length - newOpenCount;
    const resolvedCount = report.resolvedIssues.length;
    if (newOpenCount === 0 && newFixedCount === 0 && resolvedCount === 0) {
      console.log(
        "%c[Rescan] No change since the previous scan. The report above is still current.",
        "font-weight:bold;color:#003973;"
      );
      return;
    }
    console.log(
      `%c[Rescan] Changes since the previous scan: ${newOpenCount} new open, ${newFixedCount} newly fixed, ${resolvedCount} resolved.`,
      "font-weight:bold;color:#003973;"
    );
    this.logReport(report);
  }
  logAutoFixedGroup(issues) {
    if (issues.length === 0) return;
    console.groupCollapsed(
      `%c Auto-Fixed: ${issues.length} `,
      "color:white;background-color:#2e7d32;padding:3px 7px;border-radius:3px;font-weight:bold;"
    );
    for (const issue of issues) {
      console.log(`%cFound: %c${issue.message}`, "font-weight:bold;", "");
      if (issue.element)
        console.log("%cElement:", "font-style:italic;", issue.element);
      if (issue.wcagGuideline)
        console.log(
          `%cWCAG: %c${issue.wcagGuideline} (${issue.wcagLevel})`,
          "font-style:italic;color:#311b92;",
          ""
        );
      if (issue.fix) {
        console.log(
          `%cFix: %c${issue.fix.description}`,
          "font-style:italic;color:#2e7d32;",
          ""
        );
        if (issue.fix.changes.length === 0) {
          console.log("  (no change recorded on the element)");
        }
        for (const change of issue.fix.changes) {
          console.log(`  ${formatAutoFixChange(change)}`);
        }
      } else {
        console.log(
          "%cFix: %cno change record available",
          "font-style:italic;",
          ""
        );
      }
      console.log("---");
    }
    console.groupEnd();
  }
  collectARIAReferenceIssues(validation, collected) {
    for (const result of validation.missingTargets) {
      const fix = this.options.autoFix ? autoFixARIAReference(result) : null;
      const isCollapsedPopupReference = result.expanded === false && (result.attribute === "aria-controls" || result.attribute === "aria-activedescendant") && result.missingIds.length > 0 && result.unreachableIds.length === 0;
      collected.push(
        createIssue(
          isCollapsedPopupReference ? "Minor" : "Moderate",
          result.errorMessage || `Invalid ARIA reference: ${result.attribute}`,
          result.element,
          [
            result.missingIds.length > 0 ? `Ensure the element with id="${result.missingIds.join(", ")}" exists in the DOM.` : "",
            ...result.missingIds.filter(
              (id) => Object.prototype.hasOwnProperty.call(result.suggestions, id)
            ).map((id) => {
              const suggestion = result.suggestions[id];
              return suggestion.id ? `Did you mean ${describeARIATarget(suggestion)}? Reference id="${suggestion.id}" or give it id="${id}".` : `Did you mean ${describeARIATarget(suggestion)}? Give it id="${id}".`;
            }),
            result.unreachableIds.length > 0 ? `Move the element with id="${result.unreachableIds.join(", ")}" into the same shadow root, because ID references do not cross shadow boundaries.` : ""
          ].filter(Boolean).join(" "),
          "Robust",
          "4.1.2",
          fix !== null,
          "A",
          fix ?? void 0
        )
      );
    }
  }
  collectUnknownARIAAttributes(root, report, collected) {
    report.unknownARIAAttributes = findUnknownARIAAttributes(
      root,
      this.options.includeShadowDOM
    );
    for (const unknown of report.unknownARIAAttributes) {
      const fix = this.options.autoFix ? autoFixUnknownARIAAttribute(unknown.element, unknown.attribute) : null;
      collected.push(
        createIssue(
          "Moderate",
          `Unknown ARIA attribute "${unknown.attribute}"`,
          unknown.element,
          "Replace it with a valid ARIA attribute name, because browsers and assistive technology ignore unknown ones.",
          "Robust",
          "4.1.2",
          fix !== null,
          "A",
          fix ?? void 0
        )
      );
    }
  }
  logIssueGroups(allIssues) {
    for (const severity of SEVERITY_ORDER) {
      const issues = allIssues.filter(
        (i) => i.severity === severity && !i.isAutofixed
      );
      if (issues.length > 0) {
        console.groupCollapsed(
          `%c ${severity}: ${issues.length} `,
          `color:white;background-color:${SEVERITY_COLORS[severity]};padding:3px 7px;border-radius:3px;font-weight:bold;`
        );
        for (const issue of issues) {
          console.log(`%cMessage: %c${issue.message}`, "font-weight:bold;", "");
          if (issue.element)
            console.log("%cElement:", "font-style:italic;", issue.element);
          if (issue.recommendation)
            console.log(
              `%cRecommendation: %c${issue.recommendation}`,
              "font-style:italic;color:#01579b;",
              ""
            );
          if (issue.wcagGuideline)
            console.log(
              `%cWCAG: %c${issue.wcagGuideline} (${issue.wcagLevel})`,
              "font-style:italic;color:#311b92;",
              ""
            );
          console.log("---");
        }
        console.groupEnd();
      }
    }
  }
  clearMutationDebounce() {
    if (this.mutationDebounceTimeout) {
      clearTimeout(this.mutationDebounceTimeout);
      this.mutationDebounceTimeout = null;
    }
  }
  getObservedShadowRoots() {
    return [...this.observedShadowRoots];
  }
  attachMutationObserver(observer, root) {
    const target = root instanceof Document ? root.documentElement : root;
    observer.observe(target, MUTATION_OBSERVER_OPTIONS);
    this.observedShadowRoots = this.options.includeShadowDOM ? collectOpenShadowRoots(root, this.options.maxShadowDepth) : [];
    for (const shadowRoot of this.observedShadowRoots) {
      observer.observe(shadowRoot, MUTATION_OBSERVER_OPTIONS);
    }
  }
  clearShadowAttachListener() {
    if (this.shadowAttachListener) {
      removeShadowAttachListener(this.shadowAttachListener);
      this.shadowAttachListener = null;
    }
  }
  setupMutationObserver(callback, root = document) {
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
    }
    this.clearMutationDebounce();
    this.clearShadowAttachListener();
    let isScanning = false;
    const scheduleRescan = () => {
      this.clearMutationDebounce();
      this.mutationDebounceTimeout = setTimeout(
        async () => {
          this.mutationDebounceTimeout = null;
          console.warn(
            "%cDOM has changed. Re-running accessibility scan...",
            "color:orange;font-weight:bold;"
          );
          observer.disconnect();
          isScanning = true;
          let report;
          try {
            report = await this.runScan(root, true);
          } finally {
            isScanning = false;
            if (this.mutationObserver === observer) {
              this.attachMutationObserver(observer, root);
            }
          }
          if (callback) {
            callback(report);
          }
        },
        Math.max(this.options.mutationDebounceMs, this.lastScanMs * 3)
      );
    };
    const observer = new MutationObserver(scheduleRescan);
    this.mutationObserver = observer;
    this.attachMutationObserver(observer, root);
    if (this.options.includeShadowDOM) {
      const listener = (host, shadowRoot) => {
        if (this.mutationObserver !== observer) return;
        const depth = getShadowDepthWithin(host, root);
        if (depth === null || depth > this.options.maxShadowDepth) return;
        if (!isScanning && !this.observedShadowRoots.includes(shadowRoot)) {
          observer.observe(shadowRoot, MUTATION_OBSERVER_OPTIONS);
          this.observedShadowRoots.push(shadowRoot);
        }
        scheduleRescan();
      };
      this.shadowAttachListener = listener;
      addShadowAttachListener(listener);
    }
  }
  disconnectMutationObserver() {
    this.clearMutationDebounce();
    this.clearShadowAttachListener();
    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
      this.mutationObserver = null;
    }
    this.observedShadowRoots = [];
  }
};
var quickScan = async (options = {}) => {
  const scanner = new AccessibilityScanner(options);
  return scanner.scan();
};
var exportIssues = () => {
  return getIssues();
};

// src/index.ts
var logIssue2 = logIssue;
var setAttributeAndLog2 = setAttributeAndLog;
var applyStylesAndLog2 = applyStylesAndLog;
var clearIssues2 = clearIssues;
var getIssues2 = getIssues;
var quickScan2 = quickScan;
var exportIssues2 = exportIssues;
var VERSION = "1.1.0";
var init = () => {
  console.log(
    "%c Made by Yaron Koresh ",
    "background:#4CAF50;color:white;font-size:1em;font-weight:bold;padding:5px 10px;border-radius:3px;"
  );
  console.log(
    `%c Accessibility Resolver v${VERSION} - ESM Edition `,
    "background:#1976d2;color:white;font-size:0.9em;padding:3px 8px;border-radius:3px;"
  );
  const scanner = new AccessibilityScanner({
    includeShadowDOM: true,
    autoFix: true,
    logResults: true
  });
  scanner.scan().then((report) => {
    window.accessibilityScanGlobalResults = report;
    scanner.setupMutationObserver();
    return void 0;
  }).catch((error) => {
    console.error("Accessibility Resolver failed to initialize:", error);
  });
};

// src/auto.ts
if (typeof document !== "undefined") {
  if (document.readyState === "complete" || document.readyState === "interactive") {
    setTimeout(init, 0);
  } else {
    document.addEventListener("DOMContentLoaded", init);
  }
}

export { ARIA_ATTRIBUTES, ARIA_ID_REFERENCE_ATTRIBUTES, ARIA_MULTI_ID_REFERENCE_ATTRIBUTES, ARIA_POPUP_REFERENCE_ATTRIBUTES, AR_CONFIG, AccessibilityScanner, VERSION, applyStylesAndLog2 as applyStylesAndLog, autoFixFocusAppearance, autoFixTargetSize, autoFixWCAG22Results, blendColors, captureElementFix, checkFocusAppearance, checkFocusVisible, checkTargetSize, clearIssues2 as clearIssues, convertToAccessibilityIssues, describeARIATarget, diffElementSnapshots, escapeHtml, exportIssues2 as exportIssues, findShadowContext, findUnknownARIAAttributes, formatAutoFixChange, generateUniqueElementId, getARIAExpandedState, getContrastRatioBetweenColors, getDeviceOrientation, getDeviceType, getEffectiveBackgroundColorOfElement, getFormElementsWithShadow, getHeadingElementsWithShadow, getImageElementsWithShadow, getInteractiveElementsWithShadow, getIssues2 as getIssues, getLandmarkElementsWithShadow, getLuminanceFromRgb, getRootNode, getShadowHost, getShadowRoot, getWCAG22Summary, hasAccessibleNameForElement, hasAriaLabel, hasAriaLabelledby, hasExplicitLabel, hasFigcaption, hasImageAlt, hasImageWithAltInAnchor, hasOpenShadowRoot, hasParentLabel, hasTextOrValue, hasTitleAttr, hslToRgb, init, isInShadowDOM, isTextLargeForWCAG, isVisuallyHidden, logIssue2 as logIssue, originalElementStylesMap, parseCssColorString, querySelectorAllWithShadow, quickScan2 as quickScan, repairARIAReference, repairElementARIAReferences, restoreOriginalInlineStyle, rgbToHsl, runWCAG22Checks, setAttributeAndLog2 as setAttributeAndLog, snapshotElement, storeOriginalInlineStyle, suggestARIATarget, traverseShadowDOM, validateARIAReference, validateARIAReferences, validateAriaDescribedby, validateAriaLabelledby, validateElementARIAReferences };
