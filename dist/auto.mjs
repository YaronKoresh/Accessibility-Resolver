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
var DEFAULT_SHADOW_DEPTH = 10;
var shadowDepthLimit = DEFAULT_SHADOW_DEPTH;
var setShadowDepthLimit = (maxDepth = DEFAULT_SHADOW_DEPTH) => {
  shadowDepthLimit = maxDepth;
};
var querySelectorAllWithShadow = (selector, root = document) => {
  const result = traverseShadowDOM(root, {
    selector,
    maxDepth: shadowDepthLimit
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

// src/rules/backdrop-render.ts
var MAX_CANVAS_SIDE_PX = 240;
var MAX_TILES = 400;
var MAX_SAMPLES_PER_AXIS = 20;
var IMAGE_URL = /^url\(\s*(["']?)(.*?)\1\s*\)$/i;
var renders = /* @__PURE__ */ new WeakMap();
var pendingRenders = /* @__PURE__ */ new Set();
var canRenderCache = null;
var canRender = () => {
  if (canRenderCache !== null) return canRenderCache;
  try {
    canRenderCache = typeof Image !== "undefined" && document.createElement("canvas").getContext("2d") !== null;
  } catch {
    canRenderCache = false;
  }
  return canRenderCache;
};
var splitTopLevel = (value) => {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
};
var pick = (values, index, fallback) => values.length > 0 ? values[index % values.length] : fallback;
var readLayers = (style) => {
  const sizes = splitTopLevel(style.backgroundSize || "");
  const positions = splitTopLevel(style.backgroundPosition || "");
  const repeats = splitTopLevel(style.backgroundRepeat || "");
  return splitTopLevel(style.backgroundImage).map((image, index) => ({
    image,
    size: pick(sizes, index, "auto"),
    position: pick(positions, index, "0% 0%"),
    repeat: pick(repeats, index, "repeat")
  })).filter((layer) => layer.image !== "none");
};
var loadImage = (source) => new Promise(
  (resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      resolve(null);
    };
    image.src = source;
  }
);
var gradientSource = (layer, width, height) => {
  const style = [
    `width:${width}px`,
    `height:${height}px`,
    `background-image:${layer.image}`,
    `background-size:${layer.size}`,
    `background-position:${layer.position}`,
    `background-repeat:${layer.repeat}`
  ].join(";").replace(/"/g, "'");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="${style}"></div></foreignObject></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};
var resolveLength = (token, available, natural) => {
  if (!token || token === "auto") return null;
  const value = parseFloat(token);
  if (Number.isNaN(value)) return null;
  return token.endsWith("%") ? available * value / 100 : value || natural;
};
var resolveSize = (size, box, image) => {
  const naturalWidth = image.naturalWidth || box.width;
  const naturalHeight = image.naturalHeight || box.height;
  if (size === "cover" || size === "contain") {
    const fit = size === "cover" ? Math.max : Math.min;
    const ratio = fit(
      box.width / naturalWidth,
      box.height / naturalHeight
    );
    return [naturalWidth * ratio, naturalHeight * ratio];
  }
  const tokens = size.split(/\s+/);
  const width = resolveLength(
    tokens[0],
    box.width,
    naturalWidth
  );
  const height = resolveLength(
    tokens[1],
    box.height,
    naturalHeight
  );
  if (width === null && height === null) return [naturalWidth, naturalHeight];
  if (width === null) {
    return [
      naturalWidth * height / naturalHeight,
      height
    ];
  }
  if (height === null) return [width, naturalHeight * width / naturalWidth];
  return [width, height];
};
var resolveOffset = (token, available, drawn) => {
  const value = parseFloat(token ?? "");
  if (Number.isNaN(value)) return (available - drawn) / 2;
  return token.endsWith("%") ? (available - drawn) * value / 100 : value;
};
var fillRepeatedLayer = (context, image, tile, area, scale) => {
  const naturalWidth = image.naturalWidth;
  const naturalHeight = image.naturalHeight;
  if (!naturalWidth || !naturalHeight) return false;
  if (typeof context.createPattern !== "function") return false;
  const pattern = context.createPattern(image, "repeat");
  if (!pattern) return false;
  const ratioX = tile.width / naturalWidth;
  const ratioY = tile.height / naturalHeight;
  context.save();
  context.translate(tile.left * scale, tile.top * scale);
  context.scale(ratioX * scale, ratioY * scale);
  context.fillStyle = pattern;
  context.fillRect(
    (area.left - tile.left) / ratioX,
    (area.top - tile.top) / ratioY,
    area.width / ratioX,
    area.height / ratioY
  );
  context.restore();
  return true;
};
var drawImageLayer = (context, layer, image, box, scale) => {
  const [width, height] = resolveSize(layer.size, box, image);
  if (width <= 0 || height <= 0) return;
  const positions = layer.position.split(/\s+/);
  const left = resolveOffset(positions[0], box.width, width);
  const top = resolveOffset(positions[1], box.height, height);
  const repeats = layer.repeat.split(/\s+/);
  const repeatsX = repeats[0] === "repeat" || repeats[0] === "repeat-x";
  const repeatsY = (repeats[1] ?? repeats[0]) === "repeat" || repeats[0] === "repeat-y";
  if (repeatsX || repeatsY) {
    const areaLeft = repeatsX ? 0 : left;
    const areaTop = repeatsY ? 0 : top;
    const areaWidth = repeatsX ? box.width : width;
    const areaHeight = repeatsY ? box.height : height;
    const isFilled = fillRepeatedLayer(
      context,
      image,
      {
        left,
        top,
        width,
        height
      },
      {
        left: areaLeft,
        top: areaTop,
        width: areaWidth,
        height: areaHeight
      },
      scale
    );
    if (isFilled) return;
  }
  const startX = repeatsX ? left - Math.ceil(left / width) * width : left;
  const startY = repeatsY ? top - Math.ceil(top / height) * height : top;
  let tiles = 0;
  for (let y = startY; y < box.height && tiles < MAX_TILES; y += height) {
    for (let x = startX; x < box.width && tiles < MAX_TILES; x += width) {
      context.drawImage(
        image,
        x * scale,
        y * scale,
        width * scale,
        height * scale
      );
      tiles += 1;
      if (!repeatsX) break;
    }
    if (!repeatsY) break;
  }
};
var renderLayers = async (element, layers, box) => {
  const scale = Math.min(
    1,
    MAX_CANVAS_SIDE_PX / Math.max(box.width, box.height)
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(box.width * scale));
  canvas.height = Math.max(1, Math.round(box.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  const base = getEffectiveBackgroundColorOfElement(element);
  context.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let index = layers.length - 1; index >= 0; index--) {
    const layer = layers[index];
    const url = layer.image.match(IMAGE_URL);
    const image = await loadImage(
      url ? url[2] : gradientSource(layer, box.width, box.height)
    );
    if (!image) return null;
    if (url) {
      drawImageLayer(context, layer, image, box, scale);
    } else {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    }
  }
  try {
    return {
      data: context.getImageData(0, 0, canvas.width, canvas.height).data,
      width: canvas.width,
      height: canvas.height,
      scale
    };
  } catch {
    return null;
  }
};
var requestRender = (element, layers) => {
  if (!canRender()) return null;
  const box = element.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const key = [
    ...layers.map(
      (layer) => [layer.image, layer.size, layer.position, layer.repeat].join("|")
    ),
    Math.round(box.width),
    Math.round(box.height)
  ].join("|");
  const known = renders.get(element);
  if (known && known.key === key) return known.value;
  const entry = { key, value: void 0 };
  renders.set(element, entry);
  const size = {
    left: box.left,
    top: box.top,
    right: box.right,
    bottom: box.bottom,
    width: box.width,
    height: box.height
  };
  const job = renderLayers(element, layers, size).then((value) => {
    entry.value = value;
    return void 0;
  }).catch(() => {
    entry.value = null;
  }).finally(() => {
    pendingRenders.delete(job);
  });
  pendingRenders.add(job);
  return void 0;
};
var OVERLAY_PSEUDO_ELEMENTS = ["::after", "::before"];
var OVERLAY_POSITIONS = ["absolute", "fixed"];
var EDGE_INSET = "0px";
var isCoveringOverlay = (style) => style.content !== "" && style.content !== "none" && style.content !== "normal" && style.display !== "none" && style.visibility !== "hidden" && OVERLAY_POSITIONS.includes(style.position) && [style.top, style.right, style.bottom, style.left].every(
  (inset) => inset === EDGE_INSET
) && Number.parseFloat(style.opacity || "1") === 1 && !(Number.parseInt(style.zIndex, 10) < 0);
var readOverlayLayers = (element) => {
  const layers = [];
  for (const pseudo of OVERLAY_PSEUDO_ELEMENTS) {
    const style = window.getComputedStyle(element, pseudo);
    if (!isCoveringOverlay(style)) continue;
    layers.push(...readLayers(style));
    const color = style.backgroundColor;
    if (parseCssColorString(color)[3] > 0) {
      layers.push({
        image: `linear-gradient(${color}, ${color})`,
        size: "auto",
        position: "0% 0%",
        repeat: "no-repeat"
      });
    }
  }
  return layers;
};
var requestBackdropRender = (element, style) => requestRender(element, [...readOverlayLayers(element), ...readLayers(style)]);
var OBJECT_FIT_SIZES = {
  cover: "cover",
  contain: "contain",
  none: "auto",
  "scale-down": "contain"
};
var layerFor = (source, style) => ({
  image: `url("${source}")`,
  size: OBJECT_FIT_SIZES[style.objectFit] ?? "100% 100%",
  position: style.objectPosition || "50% 50%",
  repeat: "no-repeat"
});
var requestImageElementRender = (image) => {
  const source = image.currentSrc || image.getAttribute("src") || "";
  if (!source) return null;
  return requestRender(image, [
    layerFor(source, window.getComputedStyle(image))
  ]);
};
var HAVE_CURRENT_DATA = 2;
var frameSize = (media) => {
  const video = media;
  const canvas = media;
  return media.tagName.toLowerCase() === "video" ? [video.videoWidth ?? 0, video.videoHeight ?? 0] : [canvas.width ?? 0, canvas.height ?? 0];
};
var fitFrame = (fit, box, width, height) => {
  if (fit === "fill") return [box.width, box.height];
  if (fit === "none") return [width, height];
  const ratios = [box.width / width, box.height / height];
  const ratio = fit === "cover" ? Math.max(...ratios) : Math.min(...ratios);
  return [width * ratio, height * ratio];
};
var drawFrame = (media, isVideo) => {
  const box = media.getBoundingClientRect();
  const [width, height] = frameSize(media);
  if (box.width <= 0 || box.height <= 0 || width <= 0 || height <= 0) {
    return null;
  }
  const scale = Math.min(
    1,
    MAX_CANVAS_SIDE_PX / Math.max(box.width, box.height)
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(box.width * scale));
  canvas.height = Math.max(1, Math.round(box.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  const base = getEffectiveBackgroundColorOfElement(media);
  context.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const fit = isVideo ? window.getComputedStyle(media).objectFit || "contain" : "fill";
  const [drawnWidth, drawnHeight] = fitFrame(
    fit,
    box,
    width,
    height
  );
  try {
    context.drawImage(
      media,
      (box.width - drawnWidth) / 2 * scale,
      (box.height - drawnHeight) / 2 * scale,
      drawnWidth * scale,
      drawnHeight * scale
    );
    return {
      data: context.getImageData(0, 0, canvas.width, canvas.height).data,
      width: canvas.width,
      height: canvas.height,
      scale
    };
  } catch {
    return null;
  }
};
var readMediaFrame = (media) => {
  if (!canRender()) return null;
  const isVideo = media.tagName.toLowerCase() === "video";
  const video = media;
  if (!isVideo || (video.readyState ?? 0) >= HAVE_CURRENT_DATA) {
    return drawFrame(media, isVideo);
  }
  const poster = video.poster ?? "";
  return poster ? requestRender(media, [layerFor(poster, window.getComputedStyle(media))]) : null;
};
var waitForBackdropRenders = async (timeoutMs) => {
  if (pendingRenders.size === 0) return false;
  await Promise.race([
    Promise.all([...pendingRenders]),
    new Promise((resolve) => {
      setTimeout(resolve, timeoutMs);
    })
  ]);
  return true;
};
var luminanceOf = (color) => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
var sampleRegion = (rendered, box, region) => {
  const left = Math.max(region.left, box.left) - box.left;
  const top = Math.max(region.top, box.top) - box.top;
  const right = Math.min(region.right, box.right) - box.left;
  const bottom = Math.min(region.bottom, box.bottom) - box.top;
  if (right <= left || bottom <= top) return null;
  const stepX = (right - left) / MAX_SAMPLES_PER_AXIS;
  const stepY = (bottom - top) / MAX_SAMPLES_PER_AXIS;
  let darkest = null;
  let lightest = null;
  for (let row = 0; row < MAX_SAMPLES_PER_AXIS; row++) {
    for (let column = 0; column < MAX_SAMPLES_PER_AXIS; column++) {
      const x = Math.min(
        rendered.width - 1,
        Math.floor((left + (column + 0.5) * stepX) * rendered.scale)
      );
      const y = Math.min(
        rendered.height - 1,
        Math.floor((top + (row + 0.5) * stepY) * rendered.scale)
      );
      const offset = (y * rendered.width + x) * 4;
      const pixel = [
        rendered.data[offset],
        rendered.data[offset + 1],
        rendered.data[offset + 2],
        1
      ];
      if (!darkest || luminanceOf(pixel) < luminanceOf(darkest))
        darkest = pixel;
      if (!lightest || luminanceOf(pixel) > luminanceOf(lightest)) {
        lightest = pixel;
      }
    }
  }
  return darkest && lightest ? [darkest, lightest] : null;
};
var sampleRegions = (rendered, box, regions) => {
  let darkest = null;
  let lightest = null;
  for (const region of regions) {
    const sampled = sampleRegion(rendered, box, region);
    if (!sampled) continue;
    if (!darkest || luminanceOf(sampled[0]) < luminanceOf(darkest)) {
      darkest = sampled[0];
    }
    if (!lightest || luminanceOf(sampled[1]) > luminanceOf(lightest)) {
      lightest = sampled[1];
    }
  }
  return darkest && lightest ? [darkest, lightest] : null;
};

// src/rules/visibility.ts
var CLIPPING_OVERFLOWS = /* @__PURE__ */ new Set([
  "hidden",
  "clip"
]);
var toBoxRect = (left, top, right, bottom) => ({
  left,
  top,
  right,
  bottom,
  width: Math.max(0, right - left),
  height: Math.max(0, bottom - top)
});
var hasArea = (rect) => rect.width > 0 && rect.height > 0;
var getComposedParent = (element) => {
  const slot = element.assignedSlot;
  if (slot) return slot;
  if (element.parentElement) return element.parentElement;
  const rootNode = element.getRootNode();
  return typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot ? rootNode.host : null;
};
var skipsContent = (parent, child) => {
  if (parent.tagName.toLowerCase() === "details" && !parent.hasAttribute("open")) {
    const summary = Array.from(parent.children).find(
      (candidate) => candidate.tagName.toLowerCase() === "summary"
    );
    return summary !== child;
  }
  return window.getComputedStyle(parent).getPropertyValue("content-visibility") === "hidden";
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
    if (node.parentElement?.shadowRoot && !node.assignedSlot) return false;
    const parent = getComposedParent(node);
    if (parent && skipsContent(parent, node)) return false;
    node = parent;
  }
  return true;
};
var getPointerRect = (element) => {
  const own = element.getBoundingClientRect();
  if (hasArea(own)) return own;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const descendant of Array.from(element.querySelectorAll("*"))) {
    const rect = descendant.getBoundingClientRect();
    if (!hasArea(rect)) continue;
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  }
  return left === Infinity ? own : toBoxRect(left, top, right, bottom);
};
var clipToOverflowAncestors = (element, rect) => {
  let left = rect.left;
  let top = rect.top;
  let right = rect.right;
  let bottom = rect.bottom;
  let position = window.getComputedStyle(element).position;
  let ancestor = getComposedParent(element);
  while (ancestor && position !== "fixed") {
    const style = window.getComputedStyle(ancestor);
    const isContainingBlock = position !== "absolute" || style.position !== "static";
    if (isContainingBlock) {
      const clipsX = CLIPPING_OVERFLOWS.has(style.overflowX);
      const clipsY = CLIPPING_OVERFLOWS.has(style.overflowY);
      if (clipsX || clipsY) {
        const box = ancestor.getBoundingClientRect();
        if (clipsX) {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (clipsY) {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
      }
      position = style.position;
    }
    ancestor = getComposedParent(ancestor);
  }
  return {
    rect: toBoxRect(left, top, right, bottom),
    isViewportFixed: position === "fixed"
  };
};
var getPointerTarget = (element) => {
  const rect = getPointerRect(element);
  if (!hasArea(rect)) return { state: "empty", rect, isViewportFixed: false };
  const clipped = clipToOverflowAncestors(element, rect);
  return {
    state: hasArea(clipped.rect) ? "visible" : "clipped",
    rect,
    isViewportFixed: clipped.isViewportFixed
  };
};
var isKeyboardFocusable = (element) => {
  const tabindex = element.getAttribute("tabindex");
  if (tabindex !== null && parseInt(tabindex, 10) < 0) return false;
  if (element.disabled === true) return false;
  return element.closest("[inert]") === null;
};
var isHiddenFromAssistiveTechnology = (element) => {
  let node = element;
  while (node) {
    if (node.getAttribute("aria-hidden") === "true") return true;
    node = getComposedParent(node);
  }
  return !computeElementRendered(element);
};

// src/rules/backdrop.ts
var OPAQUE_ALPHA = 1;
var GRADIENT_COLOR = /rgba?\([^()]*\)|#[0-9a-f]{3,8}\b/gi;
var waitForBackdropImages = waitForBackdropRenders;
var TEXT_NODE = 3;
var MAX_TEXT_LINES = 8;
var readTextRegions = (subject) => {
  const owner = subject.ownerDocument;
  if (typeof owner.createRange !== "function") return null;
  const lines = [];
  for (const node of Array.from(subject.childNodes)) {
    if (node.nodeType !== TEXT_NODE || !(node.textContent ?? "").trim()) {
      continue;
    }
    const range = owner.createRange();
    range.selectNodeContents(node);
    if (typeof range.getClientRects !== "function") return null;
    for (const line of Array.from(range.getClientRects())) {
      if (line.width > 0 && line.height > 0) lines.push(line);
    }
  }
  return lines.length > 0 && lines.length <= MAX_TEXT_LINES ? lines : null;
};
var regionsOf = (subject, isTextOnly) => (isTextOnly ? readTextRegions(subject) : null) ?? [
  subject.getBoundingClientRect()
];
var overlay = (colors, base) => colors.map((color) => blendColors(color, base));
var readImageLayer = (element, style, subject, isTextOnly) => {
  const base = getEffectiveBackgroundColorOfElement(element);
  const rendered = requestBackdropRender(
    element,
    style
  );
  const sampled = rendered ? sampleRegions(
    rendered,
    element.getBoundingClientRect(),
    regionsOf(subject, isTextOnly)
  ) : null;
  if (sampled) {
    return {
      colors: sampled,
      hasImage: true,
      isImageMeasured: true,
      isExact: true,
      source: element
    };
  }
  const stops = /url\(/i.test(style.backgroundImage) ? [] : (style.backgroundImage.match(GRADIENT_COLOR) ?? []).map(
    (color) => parseCssColorString(color)
  );
  return {
    colors: stops.length > 0 ? overlay(stops, base) : [base],
    hasImage: true,
    isImageMeasured: stops.length > 0,
    isExact: false,
    source: element
  };
};
var DOCUMENT_POSITION_PRECEDING = 2;
var MEDIA_SELECTOR = "img, video, canvas";
var covers = (outer, inner) => {
  const x = inner.left + inner.width / 2;
  const y = inner.top + inner.height / 2;
  return outer.width > 0 && outer.height > 0 && x >= outer.left && x <= outer.right && y >= outer.top && y <= outer.bottom;
};
var readStack = (subject, rect) => {
  const owner = subject.ownerDocument;
  const view = owner.defaultView;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const isOnScreen = view !== null && x >= 0 && y >= 0 && x <= view.innerWidth && y <= view.innerHeight;
  if (!isOnScreen || typeof owner.elementsFromPoint !== "function") {
    return null;
  }
  const stack = owner.elementsFromPoint(x, y);
  const subjectIndex = stack.findIndex(
    (entry) => entry === subject || subject.contains(entry)
  );
  return subjectIndex === -1 ? null : stack.slice(subjectIndex + 1);
};
var findInStack = (subject, below) => {
  const overlays = [];
  for (const entry of below) {
    if (subject.contains(entry) || entry.contains(subject)) continue;
    const style = window.getComputedStyle(entry);
    const opacity = Number.parseFloat(style.opacity || "1");
    if (opacity === 0) continue;
    const color = parseCssColorString(style.backgroundColor);
    const alpha = color[3] * opacity;
    const hasPicture = entry.matches(MEDIA_SELECTOR) || style.backgroundImage !== "" && style.backgroundImage !== "none";
    if (hasPicture || alpha >= OPAQUE_ALPHA) {
      return { element: entry, overlays };
    }
    if (alpha > 0) overlays.push([color[0], color[1], color[2], alpha]);
  }
  return null;
};
var findPrecedingImage = (subject, rect, isHitTested) => {
  const scope = subject.getRootNode();
  if (typeof scope.querySelectorAll !== "function") return null;
  for (const image of Array.from(scope.querySelectorAll(MEDIA_SELECTOR))) {
    if (subject.contains(image) || image.contains(subject)) continue;
    if ((subject.compareDocumentPosition(image) & DOCUMENT_POSITION_PRECEDING) === 0) {
      continue;
    }
    if (!covers(image.getBoundingClientRect(), rect)) continue;
    const style = window.getComputedStyle(image);
    if (style.display === "none") continue;
    if (isHitTested && style.pointerEvents !== "none") continue;
    return { element: image, overlays: [] };
  }
  return null;
};
var findLayerBehind = (subject) => {
  const rect = subject.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const below = readStack(subject, rect);
  return (below ? findInStack(subject, below) : null) ?? findPrecedingImage(subject, rect, below !== null);
};
var readMediaElement = (media, subject, isTextOnly) => {
  const rendered = media.tagName.toLowerCase() === "img" ? requestImageElementRender(media) : readMediaFrame(media);
  const sampled = rendered ? sampleRegions(
    rendered,
    media.getBoundingClientRect(),
    regionsOf(subject, isTextOnly)
  ) : null;
  return {
    colors: sampled ?? [getEffectiveBackgroundColorOfElement(media)],
    hasImage: true,
    isImageMeasured: sampled !== null,
    isExact: sampled !== null,
    source: media
  };
};
var readLayerBehind = (layer, subject, isTextOnly) => {
  if (layer.matches(MEDIA_SELECTOR)) {
    return readMediaElement(layer, subject, isTextOnly);
  }
  const style = window.getComputedStyle(layer);
  if (style.backgroundImage && style.backgroundImage !== "none") {
    return readImageLayer(layer, style, subject, isTextOnly);
  }
  return {
    colors: [parseCssColorString(style.backgroundColor)],
    hasImage: false,
    isImageMeasured: false,
    isExact: true,
    source: layer
  };
};
var getBackdrop = (element, subject = element, isTextOnly = false) => {
  const layers = [];
  let backdrop = null;
  const behind = findLayerBehind(subject);
  let current = element;
  while (current && !backdrop) {
    if (behind && current.contains(behind.element)) {
      backdrop = readLayerBehind(behind.element, subject, isTextOnly);
      layers.push(...behind.overlays);
      break;
    }
    const style = window.getComputedStyle(current);
    const backgroundImage = style.backgroundImage;
    if (backgroundImage && backgroundImage !== "none") {
      backdrop = readImageLayer(current, style, subject, isTextOnly);
      break;
    }
    const color = parseCssColorString(style.backgroundColor);
    if (color[3] >= OPAQUE_ALPHA) {
      backdrop = {
        colors: [color],
        hasImage: false,
        isImageMeasured: false,
        isExact: true,
        source: current
      };
      break;
    }
    if (color[3] > 0) layers.push(color);
    current = getComposedParent(current);
  }
  const resolved = backdrop ?? {
    colors: [[255, 255, 255, 1]],
    hasImage: false,
    isImageMeasured: false,
    isExact: true,
    source: null
  };
  return {
    ...resolved,
    colors: resolved.colors.map((color) => {
      let result = color;
      for (let index = layers.length - 1; index >= 0; index--) {
        result = blendColors(layers[index], result);
      }
      return result;
    })
  };
};

// src/rules/focus-probe.ts
var REPLACEMENT_PROPERTIES = [
  "border-top-color",
  "border-top-width",
  "border-bottom-color",
  "border-bottom-width",
  "background-color",
  "text-decoration-line"
];
var isProbeEnabled = true;
var probeCache = /* @__PURE__ */ new WeakMap();
var setFocusProbeEnabled = (enabled) => {
  isProbeEnabled = enabled;
};
var readSnapshot = (element) => {
  const style = window.getComputedStyle(element);
  const hasOutline = style.outlineStyle !== "none" && style.outlineStyle !== "" && parseFloat(style.outlineWidth) > 0;
  return {
    outline: [style.outlineStyle, style.outlineWidth, style.outlineColor].join(
      " "
    ),
    hasOutline,
    boxShadow: style.boxShadow,
    replacements: REPLACEMENT_PROPERTIES.map(
      (property) => style.getPropertyValue(property)
    )
  };
};
var hasVisibleShadow = (boxShadow) => boxShadow !== "" && boxShadow !== "none";
var gainedIndicator = (before, after) => after.hasOutline && after.outline !== before.outline || hasVisibleShadow(after.boxShadow) && after.boxShadow !== before.boxShadow || after.replacements.some(
  (value, index) => value !== before.replacements[index]
);
var isFocusFree = (owner) => {
  const active = owner.activeElement;
  return active === null || active === owner.body || active === owner.documentElement;
};
var isFocused = (element) => {
  const root = element.getRootNode();
  return root.activeElement === element;
};
var matchesKeyboardFocus = (element) => {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
};
var probeFocus = (element) => {
  if (!isProbeEnabled) return null;
  const known = probeCache.get(element);
  if (known) return known;
  const target = element;
  if (typeof target.focus !== "function" || typeof target.blur !== "function") {
    return null;
  }
  if (!isFocusFree(element.ownerDocument)) return null;
  const before = readSnapshot(element);
  target.focus({ preventScroll: true });
  if (!isFocused(element)) {
    target.blur();
    return null;
  }
  const after = readSnapshot(element);
  const style = window.getComputedStyle(element);
  const result = {
    outlineStyle: style.outlineStyle,
    outlineWidth: style.outlineWidth,
    outlineColor: style.outlineColor,
    outlineOffset: style.outlineOffset,
    boxShadow: style.boxShadow,
    hasIndicator: gainedIndicator(before, after),
    hasOutline: after.hasOutline && after.outline !== before.outline,
    hasBox: getPointerTarget(element).state !== "empty",
    isKeyboardStyled: matchesKeyboardFocus(element)
  };
  target.blur();
  probeCache.set(element, result);
  return result;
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
  let start2 = selector.length;
  while (start2 > 0 && !isCompoundBoundary(selector[start2 - 1])) start2 -= 1;
  return selector.slice(start2);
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
var MAX_VARIABLE_SUBSTITUTIONS = 20;
var VARIABLE_FUNCTION = "var(";
var resolveCssVariables = (value, element) => {
  let resolved = value;
  for (let pass = 0; pass < MAX_VARIABLE_SUBSTITUTIONS; pass++) {
    const start2 = resolved.toLowerCase().lastIndexOf(VARIABLE_FUNCTION);
    if (start2 === -1) return resolved;
    const end = readBalanced(
      resolved,
      start2 + VARIABLE_FUNCTION.length - 1
    );
    const argument = resolved.slice(
      start2 + VARIABLE_FUNCTION.length,
      end
    );
    const comma = argument.indexOf(",");
    const name = (comma === -1 ? argument : argument.slice(0, comma)).trim();
    const fallback = comma === -1 ? "" : argument.slice(comma + 1).trim();
    const declared = window.getComputedStyle(element).getPropertyValue(name).trim();
    resolved = `${resolved.slice(0, start2)}${declared || fallback}${resolved.slice(end + 1)}`;
  }
  return resolved;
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
    const resolved = resolveCssVariables(value, element);
    if (!resolved) return;
    style[property] = resolved;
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
        const parsed = parseOutlineShorthand(resolveCssVariables(shorthand, element));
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
      Object.assign(
        style,
        parseOutlineShorthand(resolveCssVariables(shorthand, element))
      );
    }
    for (const [property, cssName] of LONGHANDS) {
      const value = resolveCssVariables(
        inlineStyle.getPropertyValue(cssName),
        element
      );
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
  let start2 = end;
  while (start2 > 0 && NAME_CHAR.test(selector[start2 - 1])) start2 -= 1;
  if (start2 === end) return selector;
  if (selector.slice(start2 - 2, start2) === "::") {
    return selector.slice(0, start2 - 2);
  }
  const isLegacy = end === selector.length && selector[start2 - 1] === ":" && LEGACY_TRAILING_PSEUDO_ELEMENTS.has(
    selector.slice(start2, end).toLowerCase()
  );
  return isLegacy ? selector.slice(0, start2 - 1) : selector;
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
var readBalanced = (text, start2) => {
  let depth = 0;
  for (let index = start2; index < text.length; index++) {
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
var RELATIONAL_PSEUDO = ":has(";
var FOCUS_PROBE_ATTRIBUTE = "data-ar-focus-probe";
var FOCUS_PROBE_SELECTOR = `[${FOCUS_PROBE_ATTRIBUTE}]`;
var relationalArgumentRanges = (selector) => {
  const ranges = [];
  const lower = selector.toLowerCase();
  let from = lower.indexOf(RELATIONAL_PSEUDO);
  while (from !== -1) {
    const open = from + RELATIONAL_PSEUDO.length - 1;
    const end = readBalanced(selector, open);
    ranges.push({ start: open + 1, end });
    from = lower.indexOf(RELATIONAL_PSEUDO, end);
  }
  return ranges;
};
var hasFocusInsideRelationalPseudo = (selector) => relationalArgumentRanges(selector).some(
  (range) => RELATED_FOCUS_PSEUDO.test(selector.slice(range.start, range.end))
);
var toFocusProbeSelector = (selector) => {
  const ranges = relationalArgumentRanges(selector);
  return selector.replace(
    RELATED_FOCUS_PSEUDOS,
    (pseudo, offset) => {
      const insideRelational = ranges.some(
        (range) => offset >= range.start && offset < range.end
      );
      return pseudo === ":focus-within" && !insideRelational ? `:is(${FOCUS_PROBE_SELECTOR}, :has(${FOCUS_PROBE_SELECTOR}))` : FOCUS_PROBE_SELECTOR;
    }
  );
};
var probedFocusSelectorMatches = (element, selector) => {
  const root = element.getRootNode?.() ?? document;
  const scope = typeof root.querySelector === "function" ? root : document;
  const probeSelector = toFocusProbeSelector(
    stripTrailingPseudoElement(selector.trim())
  );
  const hadProbe = element.hasAttribute(FOCUS_PROBE_ATTRIBUTE);
  element.setAttribute(FOCUS_PROBE_ATTRIBUTE, "");
  try {
    const styled = scope.querySelector(probeSelector);
    return styled !== null && styled !== element;
  } catch {
    return false;
  } finally {
    if (!hadProbe) element.removeAttribute(FOCUS_PROBE_ATTRIBUTE);
  }
};
var relatedFocusSelectorMatches = (element, selector) => {
  if (hasFocusInsideRelationalPseudo(selector)) {
    return probedFocusSelectorMatches(element, selector);
  }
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
      const relatedSelectors = selectors.filter(
        (selector) => !focusSelectors.includes(selector)
      );
      const applying = [...focusSelectors, ...baseSelectors];
      if (applying.length > 0) {
        matched.push({
          declaration: rule.style,
          specificity: Math.max(...applying.map(getSpecificity)),
          order: matched.length
        });
      }
      if (focusSelectors.length > 0 && declaresReplacement(rule.style, inlineRemovesBoxShadow)) {
        hasReplacement = true;
      }
      if (!hasReplacement && (declaresReplacement(rule.style) || declaresVisibleOutline(rule.style)) && relatedSelectors.some(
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
var NOT_A_POINTER_TARGET_MESSAGES = {
  empty: "Target has no rendered box, so the minimum target size does not apply",
  clipped: "Target is fully clipped by an overflow container, so the minimum target size does not apply"
};
var targetSizeNotApplicable = (element, target, state) => ({
  passed: true,
  element,
  criterion: "Target Size (Minimum)",
  wcagGuideline: "2.5.8",
  wcagLevel: "AA",
  message: NOT_A_POINTER_TARGET_MESSAGES[state],
  measurements: {
    width: target.rect.width,
    height: target.rect.height,
    minRequired: AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX,
    area: target.rect.width * target.rect.height,
    isCircular: false
  }
});
var checkTargetSize = (element) => {
  const minSize = AR_CONFIG.WCAG_22_MIN_TARGET_SIZE_PX;
  const target = pointerTargetOf(element);
  if (target.state !== "visible") {
    return targetSizeNotApplicable(element, target, target.state);
  }
  const rect = target.rect;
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
  const target = pointerTargetOf(element);
  const rect = target.rect;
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
    const siblingTarget = pointerTargetOf(sibling);
    if (siblingTarget.state !== "visible") continue;
    if (siblingTarget.isViewportFixed !== target.isViewportFixed) continue;
    const siblingRect = siblingTarget.rect;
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
var getOutlineBackdrop = (element, outlineOffset) => {
  const parent = getComposedParent(element);
  return getBackdrop(outlineOffset >= 0 && parent ? parent : element, element);
};
var lowestContrast = (color, backdrop) => Math.min(
  ...backdrop.colors.map(
    (background) => getContrastRatioBetweenColors(blendColors(color, background), background)
  )
);
var describeImageBackdrop = (backdrop) => {
  if (!backdrop.hasImage) return "";
  return backdrop.isImageMeasured ? " Measured against the darkest and lightest colors of the background image or gradient behind the indicator." : " The background image behind the indicator could not be read, so the contrast was measured against the background color under it. Check it by eye.";
};
var checkFocusAppearance = (element) => {
  const focusedStyle = getFocusedStyle(element);
  const declared = measureFocusAppearance(
    element,
    focusedStyle
  );
  if (declared.passed) return declared;
  const probe = probeFocus(element);
  if (probe?.hasOutline) {
    return measureFocusAppearance(element, { ...probe});
  }
  const isProbeConclusive = probe !== null && probe.isKeyboardStyled;
  if (isProbeConclusive || !keepsBrowserFocusRing(element, focusedStyle)) {
    return declared;
  }
  return {
    ...declared,
    passed: true,
    message: "Browser default focus ring is kept; it could not be measured from the page",
    recommendation: void 0
  };
};
var keepsBrowserFocusRing = (element, focusedStyle) => {
  if (focusedStyle.fromFocusRule) return false;
  if (focusIndicatorStateOf(element).outlineSuppressed) return false;
  const style = focusedStyle.outlineStyle;
  if (style !== "none" && style !== "") return false;
  const boxShadow = focusedStyle.boxShadow.trim();
  return boxShadow === "" || /(?:^|\s)none$/i.test(boxShadow);
};
var measureFocusAppearance = (element, focusedStyle) => {
  const rect = element.getBoundingClientRect();
  const minThickness = AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_THICKNESS_PX;
  const outlineStyle = focusedStyle.outlineStyle;
  const declaredWidth = cssLengthToPx(
    focusedStyle.outlineWidth,
    element
  );
  const outlineWidth = outlineStyle === "auto" && declaredWidth > 0 ? Math.max(declaredWidth, minThickness) : declaredWidth;
  const outlineOffset = cssLengthToPx(
    focusedStyle.outlineOffset,
    element
  );
  const outlineColor = focusedStyle.outlineColor;
  const perimeter = 2 * (rect.width + rect.height);
  const minArea = perimeter * minThickness;
  const focusIndicatorArea = outlineWidth > 0 ? perimeter * outlineWidth : 0;
  const backdrop = getOutlineBackdrop(element, outlineOffset);
  let contrastRatio = 0;
  if (outlineColor && outlineColor !== "transparent") {
    contrastRatio = lowestContrast(
      parseCssColorString(
        outlineColor.trim().toLowerCase() === "currentcolor" ? window.getComputedStyle(element).color : outlineColor
      ),
      backdrop
    );
  }
  const boxShadow = focusedStyle.boxShadow;
  const hasBoxShadowIndicator = Boolean(boxShadow) && !/(?:^|\s)none$/i.test(boxShadow.trim());
  const meetsMinArea = focusIndicatorArea >= minArea || outlineWidth >= minThickness || hasBoxShadowIndicator;
  const meetsContrast = contrastRatio >= AR_CONFIG.WCAG_22_FOCUS_INDICATOR_MIN_CONTRAST;
  const indicatorState = focusIndicatorStateOf(element);
  const isIndicatorRemoved = indicatorState.outlineSuppressed && !indicatorState.hasReplacement;
  const hasFocusIndicator = !isIndicatorRemoved && (outlineStyle !== "none" && outlineWidth > 0 || hasBoxShadowIndicator);
  const passed = hasFocusIndicator && meetsMinArea && meetsContrast;
  return {
    passed,
    element,
    criterion: "Focus Appearance",
    wcagGuideline: "2.4.13",
    wcagLevel: "AAA",
    message: passed ? "Focus indicator meets WCAG 2.2 requirements" : hasFocusIndicator ? `Focus indicator may not meet WCAG 2.2 requirements (contrast: ${contrastRatio.toFixed(2)}:1, outline: ${outlineWidth}px)` : "No visible focus indicator detected",
    recommendation: passed ? void 0 : !hasFocusIndicator ? "Add a visible focus indicator using outline or box-shadow. The indicator should be at least 2px thick with 3:1 contrast." : !meetsContrast ? `Increase focus indicator contrast to at least 3:1 (current: ${contrastRatio.toFixed(2)}:1).${describeImageBackdrop(backdrop)}` : "Increase focus indicator thickness to at least 2 CSS pixels.",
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
  const state = focusIndicatorStateOf(element);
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
var FOCUS_FIX_OUTLINE_OFFSET_PX = 2;
var FOCUS_VARIANT_COLORS = [
  [FOCUS_VARIANT_DEFAULT, "#0056b3"],
  [FOCUS_VARIANT_LIGHT, "#ffffff"],
  [FOCUS_VARIANT_DARK, "#000000"]
];
var pickFocusVariant = (element) => {
  const backdrop = getOutlineBackdrop(
    element,
    FOCUS_FIX_OUTLINE_OFFSET_PX
  );
  let best = FOCUS_VARIANT_DEFAULT;
  let bestRatio = 0;
  for (const [variant, color] of FOCUS_VARIANT_COLORS) {
    const ratio = lowestContrast(parseCssColorString(color), backdrop);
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
          outline-offset: ${FOCUS_FIX_OUTLINE_OFFSET_PX}px !important;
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
var pointerTargetCache = /* @__PURE__ */ new WeakMap();
var focusIndicatorStateCache = /* @__PURE__ */ new WeakMap();
var resetScanCaches = () => {
  renderedCache = /* @__PURE__ */ new WeakMap();
  neighbourCache = /* @__PURE__ */ new WeakMap();
  pointerTargetCache = /* @__PURE__ */ new WeakMap();
  focusIndicatorStateCache = /* @__PURE__ */ new WeakMap();
};
var readFocusIndicatorState = (element) => {
  const state = getFocusIndicatorState(element);
  if (!state.outlineSuppressed || state.hasReplacement) return state;
  return probeFocus(element)?.hasIndicator ? { ...state, hasReplacement: true } : state;
};
var focusIndicatorStateOf = (element) => {
  if (scanCacheDepth === 0) return readFocusIndicatorState(element);
  const known = focusIndicatorStateCache.get(element);
  if (known) return known;
  const state = readFocusIndicatorState(element);
  focusIndicatorStateCache.set(element, state);
  return state;
};
var pointerTargetOf = (element) => {
  if (scanCacheDepth === 0) return getPointerTarget(element);
  const known = pointerTargetCache.get(element);
  if (known) return known;
  const target = getPointerTarget(element);
  pointerTargetCache.set(element, target);
  return target;
};
var withScanCache = (run) => {
  if (scanCacheDepth === 0) resetScanCaches();
  scanCacheDepth += 1;
  try {
    return run();
  } finally {
    scanCacheDepth -= 1;
    if (scanCacheDepth === 0) resetScanCaches();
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
    if (!isKeyboardFocusable(element)) continue;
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

// src/rules/keyboard.ts
var FOCUSABLE_SELECTOR = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, summary, audio[controls], video[controls], [contenteditable=""], [contenteditable="true"], [tabindex]';
var findAriaHiddenAncestor = (element) => {
  let node = element;
  while (node) {
    if (node.getAttribute("aria-hidden") === "true") return node;
    node = getComposedParent(node);
  }
  return null;
};
var describeAncestor = (element, ancestor) => {
  if (ancestor === element) return "the element itself";
  const tagName = ancestor.tagName.toLowerCase();
  return ancestor.id ? `<${tagName} id="${ancestor.id}">` : `<${tagName}>`;
};
var checkFocusableInAriaHidden = (element) => {
  const hiddenAncestor = findAriaHiddenAncestor(element);
  const passed = hiddenAncestor === null;
  return {
    passed,
    element,
    criterion: "Name, Role, Value",
    wcagGuideline: "4.1.2",
    wcagLevel: "A",
    severity: "Critical",
    message: hiddenAncestor ? `Keyboard-focusable element is hidden from assistive technology by aria-hidden="true" on ${describeAncestor(element, hiddenAncestor)}` : "Keyboard-focusable element is exposed to assistive technology",
    recommendation: passed ? void 0 : 'A screen reader user reaches this element with Tab and hears nothing. Remove aria-hidden="true" if the element is meant to be used, or take the element out of the focus order with tabindex="-1", the disabled attribute, the inert attribute or display: none.'
  };
};
var readTabindex = (element) => {
  const value = element.getAttribute("tabindex");
  if (value === null) return null;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};
var checkPositiveTabindex = (element) => {
  const tabindex = readTabindex(element);
  const passed = tabindex === null || tabindex <= 0;
  return {
    passed,
    element,
    criterion: "Focus Order",
    wcagGuideline: "2.4.3",
    wcagLevel: "A",
    severity: "Moderate",
    message: passed ? "Element follows the document focus order" : `Positive tabindex="${tabindex}" moves the element ahead of the rest of the page in the focus order`,
    recommendation: passed ? void 0 : 'Elements with a positive tabindex receive focus before everything else, whatever their place on the page. Use tabindex="0" and put the element where it belongs in the DOM order.'
  };
};
var documentHasLayout = (element) => {
  const rect = element.ownerDocument.documentElement.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};
var checkFocusStopRendered = (element) => {
  const passed = !documentHasLayout(element) || getPointerTarget(element).state !== "empty" || probeFocus(element)?.hasBox === true;
  return {
    passed,
    element,
    criterion: "Focus Visible",
    wcagGuideline: "2.4.7",
    wcagLevel: "AA",
    severity: "Critical",
    message: passed ? "Keyboard-focusable element has a rendered box" : "Keyboard focus lands on an element with no rendered box, so the user cannot see where the focus is",
    recommendation: passed ? void 0 : 'The element and its content measure 0 by 0 pixels but it is still in the focus order. Take it out of the focus order while it is unused (tabindex="-1", the disabled attribute, the inert attribute or display: none), or give it visible content.'
  };
};
var runKeyboardChecks = (root = document, includeShadowDOM = true) => {
  const elements = includeShadowDOM ? querySelectorAllWithShadow(FOCUSABLE_SELECTOR, root) : Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR));
  const results = [];
  for (const element of elements) {
    if (!isKeyboardFocusable(element) || !computeElementRendered(element)) {
      continue;
    }
    results.push(checkFocusableInAriaHidden(element));
    results.push(checkPositiveTabindex(element));
    results.push(checkFocusStopRendered(element));
  }
  return results;
};

// src/rules/accname.ts
var NAME_DEPTH_LIMIT = 12;
var TEXT_NODE2 = 3;
var ELEMENT_NODE = 1;
var NO_NAME_FROM_CONTENT_ROLES = /* @__PURE__ */ new Set([
  "combobox",
  "listbox",
  "slider",
  "spinbutton",
  "textbox",
  "searchbox",
  "scrollbar",
  "progressbar",
  "img"
]);
var SELF_NAMING_INPUT_TYPES = /* @__PURE__ */ new Set([
  "submit",
  "reset"
]);
var VALUE_NAMED_INPUT_TYPES = /* @__PURE__ */ new Set([
  "button",
  "submit",
  "reset"
]);
var cleanText = (text) => (text ?? "").replace(/\s+/g, " ").trim();
var roleOf = (element) => cleanText(element.getAttribute("role")).toLowerCase().split(" ")[0] ?? "";
var isSkippedInName = (element) => {
  if (element.getAttribute("aria-hidden") === "true") return true;
  const style = window.getComputedStyle(element);
  return style.display === "none" || style.visibility === "hidden";
};
var readPseudoStyle = (element, pseudo) => {
  try {
    return window.getComputedStyle(element, pseudo);
  } catch {
    return null;
  }
};
var generatedText = (element, pseudo) => {
  const content = readPseudoStyle(element, pseudo)?.content ?? "";
  if (!content || content === "none" || content === "normal") return "";
  const alternative = content.match(
    /\/\s*(["'])(.*?)\1\s*$/
  );
  if (alternative) return alternative[2];
  return Array.from(content.matchAll(/(["'])((?:\\.|(?!\1).)*)\1/g)).map((match) => match[2]).join("").replace(/[\uE000-\uF8FF]/g, "");
};
var svgTitle = (element) => {
  const title = Array.from(element.children).find(
    (child) => child.tagName.toLowerCase() === "title"
  );
  return cleanText(title?.textContent);
};
var embeddedControlValue = (element) => {
  const tagName = element.tagName.toLowerCase();
  const role = roleOf(element);
  if (tagName === "select") {
    const selected = Array.from(
      element.selectedOptions ?? []
    )[0];
    return cleanText(selected?.textContent);
  }
  if (tagName === "textarea" || role === "textbox") {
    return cleanText(
      element.value ?? element.textContent
    );
  }
  if (tagName === "input") {
    const type = cleanText(element.getAttribute("type")).toLowerCase();
    if (["checkbox", "radio", "hidden", "file", "password"].includes(type)) {
      return "";
    }
    return cleanText(element.value);
  }
  if (role === "slider" || role === "spinbutton") {
    return cleanText(
      element.getAttribute("aria-valuetext") ?? element.getAttribute("aria-valuenow")
    );
  }
  return null;
};
var ownedElements = (element) => {
  const scope = element.getRootNode();
  if (typeof scope.getElementById !== "function") return [];
  return cleanText(element.getAttribute("aria-owns")).split(" ").filter(Boolean).map((id) => scope.getElementById(id)).filter((owned) => owned !== null);
};
var contentText = (element, depth, subject) => {
  const parts = [generatedText(element, "::before")];
  const slotted = element.tagName.toLowerCase() === "slot" ? element.assignedNodes?.({ flatten: true }) ?? [] : [];
  const children = [
    ...slotted.length > 0 ? slotted : Array.from((element.shadowRoot ?? element).childNodes),
    ...ownedElements(element)
  ];
  for (const node of children) {
    if (node.nodeType === TEXT_NODE2) {
      parts.push(node.textContent ?? "");
    } else if (node.nodeType === ELEMENT_NODE) {
      parts.push(textAlternative(node, depth + 1, false, subject));
    }
  }
  parts.push(generatedText(element, "::after"));
  return cleanText(parts.join(" "));
};
var referencedText = (element, subject) => {
  const scope = element.getRootNode();
  if (typeof scope.getElementById !== "function") return "";
  return cleanText(
    cleanText(element.getAttribute("aria-labelledby")).split(" ").filter(Boolean).map((id) => {
      const target = scope.getElementById(id);
      if (!target) return "";
      return target === element ? ownText(target, 0, subject) : textAlternative(target, 0, true, subject, false);
    }).join(" ")
  );
};
var ownText = (element, depth, subject) => {
  const label = cleanText(element.getAttribute("aria-label"));
  if (label) return label;
  const tagName = element.tagName.toLowerCase();
  if (tagName === "img" || tagName === "area") {
    return cleanText(element.getAttribute("alt")) || cleanText(element.getAttribute("title"));
  }
  if (tagName === "svg") {
    return svgTitle(element) || cleanText(element.getAttribute("title"));
  }
  if (element !== subject) {
    const embedded = embeddedControlValue(element);
    if (embedded !== null) return embedded;
  }
  return contentText(element, depth, subject) || cleanText(element.getAttribute("title"));
};
var textAlternative = (element, depth, isReferenced, subject, followsLabelledBy = true) => {
  if (depth > NAME_DEPTH_LIMIT) return "";
  if (!isReferenced && isSkippedInName(element)) return "";
  if (followsLabelledBy && element !== subject) {
    const referenced = referencedText(element, subject);
    if (referenced) return referenced;
  }
  return ownText(element, depth, subject);
};
var labelText = (element) => {
  const labels = Array.from(
    element.labels ?? []
  );
  if (labels.length === 0) {
    const scope = element.getRootNode();
    if (element.id && typeof scope.querySelectorAll === "function") {
      for (const label of Array.from(scope.querySelectorAll("label"))) {
        if (label.getAttribute("for") === element.id) labels.push(label);
      }
    }
    const wrapping = element.closest("label");
    if (wrapping && !labels.includes(wrapping)) labels.push(wrapping);
  }
  return cleanText(
    labels.map((label) => textAlternative(label, 0, true, element)).join(" ")
  );
};
var fieldName = (element) => {
  const tagName = element.tagName.toLowerCase();
  const type = cleanText(element.getAttribute("type")).toLowerCase();
  const label = labelText(element);
  if (label) return { name: label, source: "label" };
  if (tagName === "input" && type === "image") {
    const alt = cleanText(element.getAttribute("alt"));
    if (alt) return { name: alt, source: "alt" };
  }
  if (tagName === "input" && VALUE_NAMED_INPUT_TYPES.has(type)) {
    const value = cleanText(element.getAttribute("value")) || (SELF_NAMING_INPUT_TYPES.has(type) ? type : "");
    if (value) return { name: value, source: "value" };
  }
  const title = cleanText(element.getAttribute("title"));
  if (title) return { name: title, source: "title" };
  const placeholder = cleanText(element.getAttribute("placeholder"));
  return placeholder ? { name: placeholder, source: "placeholder" } : { name: "", source: "none" };
};
var computeAccessibleName = (element) => {
  const referenced = referencedText(element, element);
  if (referenced) return { name: referenced, source: "aria-labelledby" };
  const label = cleanText(element.getAttribute("aria-label"));
  if (label) return { name: label, source: "aria-label" };
  const tagName = element.tagName.toLowerCase();
  if (tagName === "input" || tagName === "select" || tagName === "textarea") {
    return fieldName(element);
  }
  if (tagName === "img" || tagName === "area" || tagName === "svg") {
    const alternative = ownText(element, 0, element);
    return alternative ? { name: alternative, source: tagName === "svg" ? "content" : "alt" } : { name: "", source: "none" };
  }
  const title = cleanText(element.getAttribute("title"));
  if (!NO_NAME_FROM_CONTENT_ROLES.has(roleOf(element))) {
    const content = contentText(element, 0, element);
    if (content) return { name: content, source: "content" };
  }
  return title ? { name: title, source: "title" } : { name: "", source: "none" };
};
var getAccessibleName = (element) => computeAccessibleName(element).name;

// src/rules/content.ts
var TEXT_CONTRAST_NORMAL = 4.5;
var TEXT_CONTRAST_LARGE = 3;
var MIN_TEXT_BOX_PX = 2;
var IMAGE_SELECTOR = 'img, area[href], input[type="image"], [role="img"]';
var NAMED_CONTROL_SELECTOR = 'button, a[href], summary, select, textarea, input:not([type="hidden"]):not([type="image"]), [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="combobox"], [role="textbox"], [role="slider"]';
var clean = cleanText;
var isDecorative = (element) => {
  const role = clean(element.getAttribute("role")).toLowerCase();
  return role === "presentation" || role === "none";
};
var describeTag = (element) => {
  const role = element.getAttribute("role");
  const tagName = element.tagName.toLowerCase();
  return role ? `<${tagName} role="${role}">` : `<${tagName}>`;
};
var checkImageAlternative = (element) => {
  const tagName = element.tagName.toLowerCase();
  const isMarkedDecorative = isDecorative(element) || tagName === "img" && element.getAttribute("alt") === "";
  const passed = isMarkedDecorative || getAccessibleName(element) !== "";
  return {
    passed,
    element,
    criterion: "Non-text Content",
    wcagGuideline: "1.1.1",
    wcagLevel: "A",
    severity: "Critical",
    message: passed ? "Image has a text alternative or is marked as decorative" : `Image ${describeTag(element)} has no text alternative`,
    recommendation: passed ? void 0 : 'Add an alt attribute that says what the image shows or does. Use alt="" only for an image that is purely decorative.'
  };
};
var checkControlName = (element) => {
  const passed = getAccessibleName(element) !== "";
  const tagName = element.tagName.toLowerCase();
  const isField = tagName === "input" || tagName === "select" || tagName === "textarea";
  return {
    passed,
    element,
    criterion: "Name, Role, Value",
    wcagGuideline: "4.1.2",
    wcagLevel: "A",
    severity: "Critical",
    message: passed ? "Control has an accessible name" : `Control ${describeTag(element)} has no accessible name`,
    recommendation: passed ? void 0 : isField ? "Connect a visible label with <label for>, or add aria-label or aria-labelledby. A placeholder alone disappears when the user types." : "Add visible text, an alt attribute on the image inside it, or aria-label, so a screen reader can announce what the control does."
  };
};
var hasOwnText = (element) => Array.from(element.childNodes).some(
  (node) => node.nodeType === 3 && clean(node.textContent) !== ""
);
var isFadedOut = (element) => {
  let node = element;
  while (node) {
    if (parseFloat(window.getComputedStyle(node).opacity) === 0) return true;
    node = getComposedParent(node);
  }
  return false;
};
var isTextMeasurable = (element) => {
  if (element.disabled === true) return false;
  if (element.closest('[aria-disabled="true"], [inert]')) return false;
  if (!computeElementRendered(element) || isFadedOut(element)) return false;
  const target = getPointerTarget(element);
  return target.state === "visible" && target.rect.width >= MIN_TEXT_BOX_PX && target.rect.height >= MIN_TEXT_BOX_PX;
};
var formatColor = (color) => `rgb(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(color[2])})`;
var fade = (color, behind, opacity) => blendColors([color[0], color[1], color[2], opacity], behind);
var applyOpacity = (element, source, text, background) => {
  let shownText = text;
  let shownBackground = background;
  let node = element;
  while (node) {
    const opacity = parseFloat(window.getComputedStyle(node).opacity);
    const parent = getComposedParent(node);
    if (opacity < 1) {
      const behind = parent ? getBackdrop(parent, element).colors[0] : [255, 255, 255, 1];
      shownText = fade(shownText, behind, opacity);
      if (source && (node === source || node.contains(source))) {
        shownBackground = fade(shownBackground, behind, opacity);
      }
    }
    node = parent;
  }
  return [shownText, shownBackground];
};
var measureContrast = (element, textColor, subject) => {
  const backdrop = getBackdrop(element, element, true);
  const pairs = backdrop.colors.map(
    (background) => applyOpacity(
      element,
      backdrop.source,
      blendColors(textColor, background),
      background
    )
  );
  const ratios = pairs.map(
    ([text, background]) => getContrastRatioBetweenColors(text, background)
  );
  const ratio = backdrop.isExact ? Math.min(...ratios) : Math.max(...ratios);
  const required = isTextLargeForWCAG(element) ? TEXT_CONTRAST_LARGE : TEXT_CONTRAST_NORMAL;
  const isUnmeasured = backdrop.hasImage && !backdrop.isImageMeasured;
  const passed = textColor[3] === 0 || !isUnmeasured && ratio >= required;
  const [worstText, worstBackground] = pairs[ratios.indexOf(ratio)];
  const base = {
    passed,
    element,
    criterion: "Contrast (Minimum)",
    wcagGuideline: "1.4.3",
    wcagLevel: "AA"
  };
  if (!passed && isUnmeasured) {
    return {
      unmeasuredSource: backdrop.source,
      result: {
        ...base,
        severity: "Info",
        message: `${subject} contrast could not be measured: the background image behind it cannot be read`,
        recommendation: `Check by eye that the text has a contrast of at least ${required}:1 against every part of the image it covers.`
      }
    };
  }
  return {
    unmeasuredSource: null,
    result: {
      ...base,
      severity: "Moderate",
      message: passed ? `${subject} contrast meets the minimum` : `${subject} contrast is ${ratio.toFixed(2)}:1, below the required ${required}:1 (${formatColor(worstText)} on ${formatColor(worstBackground)})`,
      recommendation: passed ? void 0 : `Darken or lighten the text or its background until the contrast is at least ${required}:1.`
    }
  };
};
var measureTextContrast = (element) => measureContrast(
  element,
  parseCssColorString(window.getComputedStyle(element).color),
  "Text"
);
var readPlaceholderColor = (element) => {
  const style = readPseudoStyle(element, "::placeholder") ?? window.getComputedStyle(element);
  const color = parseCssColorString(style.color);
  const opacity = parseFloat(style.opacity);
  return [
    color[0],
    color[1],
    color[2],
    color[3] * (Number.isNaN(opacity) ? 1 : opacity)
  ];
};
var measurePlaceholderContrast = (element) => measureContrast(element, readPlaceholderColor(element), "Placeholder text");
var checkTextContrast = (element) => measureTextContrast(element).result;
var checkPlaceholderContrast = (element) => measurePlaceholderContrast(element).result;
var showsPlaceholder = (element) => clean(element.getAttribute("placeholder")) !== "" && (element.value ?? "") === "";
var collect = (selector, root, includeShadowDOM) => includeShadowDOM ? querySelectorAllWithShadow(selector, root) : Array.from(root.querySelectorAll(selector));
var findShownImage = (element) => {
  if (element.tagName.toLowerCase() !== "area") return element;
  const name = clean(element.closest("map")?.getAttribute("name"));
  if (!name) return null;
  const scope = element.getRootNode();
  if (typeof scope.querySelectorAll !== "function") return null;
  return Array.from(scope.querySelectorAll("img[usemap], object[usemap]")).find(
    (image) => clean(image.getAttribute("usemap")).replace(/^#/, "") === name && !isHiddenFromAssistiveTechnology(image)
  ) ?? null;
};
var runContentChecks = (root = document, includeShadowDOM = true) => {
  const results = [];
  for (const element of collect(IMAGE_SELECTOR, root, includeShadowDOM)) {
    const shown = findShownImage(element);
    if (!shown || isHiddenFromAssistiveTechnology(shown)) continue;
    results.push(checkImageAlternative(element));
  }
  for (const element of collect(
    NAMED_CONTROL_SELECTOR,
    root,
    includeShadowDOM
  )) {
    if (isHiddenFromAssistiveTechnology(element)) continue;
    results.push(checkControlName(element));
  }
  const unmeasured = /* @__PURE__ */ new Set();
  const addContrast = (measurement) => {
    if (measurement.unmeasuredSource) {
      if (unmeasured.has(measurement.unmeasuredSource)) return;
      unmeasured.add(measurement.unmeasuredSource);
    }
    results.push(measurement.result);
  };
  for (const element of collect("body *", root, includeShadowDOM)) {
    if (!isTextMeasurable(element)) continue;
    if (hasOwnText(element)) addContrast(measureTextContrast(element));
    if (showsPlaceholder(element)) {
      addContrast(measurePlaceholderContrast(element));
    }
  }
  return results;
};

// src/rules/findings.ts
var toCheckResult = (finding) => ({
  passed: false,
  element: finding.element,
  ...finding.relatedElements ? { relatedElements: finding.relatedElements } : {},
  criterion: finding.criterion,
  wcagGuideline: finding.guideline,
  wcagLevel: finding.level ?? "A",
  severity: finding.severity,
  message: finding.message,
  recommendation: finding.recommendation
});
var tagOf = (element) => element.tagName.toLowerCase();
var describeElementTag = (element) => {
  const role = element.getAttribute("role");
  return role ? `<${tagOf(element)} role="${role}">` : `<${tagOf(element)}>`;
};

// src/rules/aa.ts
var MIN_ZOOM_SCALE = 2;
var MIN_FOREIGN_LETTERS = 40;
var FOREIGN_SHARE = 0.9;
var LANGUAGE_TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;
var VIDEO_HOSTS = /(?:youtube(?:-nocookie)?\.com\/embed|player\.vimeo\.com\/video|dailymotion\.com\/embed|facebook\.com\/plugins\/video|wistia\.(?:com|net)\/embed)/i;
var LANGUAGE_EXEMPT_TAGS = /* @__PURE__ */ new Set([
  "html",
  "script",
  "style",
  "noscript",
  "template",
  "textarea",
  "code",
  "pre",
  "kbd",
  "samp"
]);
var SCRIPT_PATTERNS = [
  ["latin", /[A-Za-z\u00C0-\u024F]/g],
  ["hebrew", /[\u0590-\u05FF]/g],
  ["arabic", /[\u0600-\u06FF]/g],
  ["cyrillic", /[\u0400-\u04FF]/g],
  ["greek", /[\u0370-\u03FF]/g],
  ["cjk", /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g]
];
var LANGUAGE_SCRIPTS = {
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
  ko: "cjk"
};
var parseViewport = (content) => {
  const settings = {};
  for (const part of content.split(/[,;]/)) {
    const [key, value] = part.split("=");
    if (key && value) settings[key.trim().toLowerCase()] = value.trim();
  }
  return settings;
};
var checkViewportZoom = (owner) => {
  const meta = owner.querySelector('meta[name="viewport" i]');
  if (!meta) return [];
  const settings = parseViewport(
    meta.getAttribute("content") ?? ""
  );
  const scalable = (settings["user-scalable"] ?? "").toLowerCase();
  const maximum = parseFloat(settings["maximum-scale"] ?? "");
  const blocksZoom = scalable === "no" || scalable === "0" || !Number.isNaN(maximum) && maximum < MIN_ZOOM_SCALE;
  if (!blocksZoom) return [];
  return [
    {
      element: meta,
      guideline: "1.4.4",
      criterion: "Resize Text",
      level: "AA",
      severity: "Critical",
      message: "The viewport meta tag stops the user from zooming to 200%",
      recommendation: "Remove user-scalable=no and any maximum-scale below 2 from the viewport meta tag."
    }
  ];
};
var labelTextFindings = (element) => {
  const tag = tagOf(element);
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
      recommendation: "Write text that describes the field or the group, or remove the empty element."
    }
  ];
};
var scriptOfLanguage = (lang) => LANGUAGE_SCRIPTS[lang.toLowerCase().split("-")[0]] ?? "latin";
var inheritedLanguage = (element) => {
  let node = element;
  while (node) {
    const lang = cleanText(node.getAttribute("lang"));
    if (lang) return lang;
    node = getComposedParent(node);
  }
  return "";
};
var ownTextOf = (element) => Array.from(element.childNodes).filter((node) => node.nodeType === 3).map((node) => node.textContent ?? "").join(" ");
var dominantScript = (text) => {
  let total = 0;
  let best = null;
  for (const [script, pattern] of SCRIPT_PATTERNS) {
    const count = (text.match(pattern) ?? []).length;
    total += count;
    if (!best || count > best[1]) best = [script, count];
  }
  return best ? [best[0], best[1], total] : null;
};
var languageFindings = (element) => {
  const tag = tagOf(element);
  if (LANGUAGE_EXEMPT_TAGS.has(tag)) return [];
  const declared = element.getAttribute("lang");
  if (declared !== null && !LANGUAGE_TAG.test(cleanText(declared))) {
    return [
      {
        element,
        guideline: "3.1.2",
        criterion: "Language of Parts",
        level: "AA",
        severity: "Moderate",
        message: `lang="${declared}" is not a valid language tag`,
        recommendation: 'Use a valid language tag such as lang="en" or lang="he".'
      }
    ];
  }
  const language = inheritedLanguage(element);
  if (!language) return [];
  const measured = dominantScript(
    ownTextOf(element)
  );
  if (!measured) return [];
  const [script, count, total] = measured;
  if (count < MIN_FOREIGN_LETTERS || count / total < FOREIGN_SHARE || script === scriptOfLanguage(language)) {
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
      recommendation: "Add a lang attribute with the language of this passage, so a screen reader switches to the right voice."
    }
  ];
};
var embeddedVideoFindings = (element) => {
  if (tagOf(element) !== "iframe") return [];
  const source = element.getAttribute("src") ?? element.getAttribute("data-src") ?? "";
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
      recommendation: "Open the video and check that it has captions for all spoken content. For YouTube, cc_load_policy=1 in the embed address turns them on by default."
    }
  ];
};

// src/rules/interaction.ts
var INTERACTIVE_ROLES = /* @__PURE__ */ new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "combobox",
  "slider",
  "spinbutton",
  "textbox",
  "searchbox",
  "treeitem"
]);
var NATIVE_FOCUSABLE_SELECTOR = "a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable='true'], [contenteditable='']";
var OPERABLE_SELECTOR = `${NATIVE_FOCUSABLE_SELECTOR}, [tabindex]`;
var POINTER_EXEMPT_SELECTOR = "label, summary, option, optgroup, details, html, body";
var CLICK_EVENTS = /* @__PURE__ */ new Set([
  "click",
  "mousedown",
  "mouseup",
  "pointerdown",
  "pointerup",
  "touchstart",
  "touchend"
]);
var clickListeners = /* @__PURE__ */ new WeakSet();
var originalAddEventListener = null;
var eventTargetClass = () => typeof window === "undefined" ? void 0 : window.EventTarget;
var trackClickListeners = () => {
  const target = eventTargetClass();
  if (originalAddEventListener || !target) return;
  const original = target.prototype.addEventListener;
  originalAddEventListener = original;
  target.prototype.addEventListener = function(type, listener, options) {
    if (listener && CLICK_EVENTS.has(type)) {
      clickListeners.add(this ?? window);
    }
    original.call(this, type, listener, options);
  };
};
var stopTrackingClickListeners = () => {
  delegatedReadAt = -Infinity;
  const target = eventTargetClass();
  if (!originalAddEventListener || !target) return;
  target.prototype.addEventListener = originalAddEventListener;
  originalAddEventListener = null;
  clickListeners = /* @__PURE__ */ new WeakSet();
};
var DELEGATION_CACHE_MS = 1e3;
var HANDLER_ATTRIBUTES = [
  "ng-click",
  "data-ng-click",
  "@click",
  "v-on:click",
  "x-on:click",
  "wire:click",
  "hx-get",
  "hx-post",
  "hx-put",
  "hx-delete",
  "hx-patch",
  "data-toggle",
  "data-bs-toggle",
  "data-dismiss",
  "data-bs-dismiss",
  "data-fancybox"
];
var STIMULUS_CLICK = /(^|\s)(click->|[\w-]+#)/;
var delegatedClicks = [];
var delegatedReadAt = -Infinity;
var getJQuery = () => window.jQuery;
var readJQueryClicks = (jquery, node) => {
  try {
    const events = jquery._data?.(node, "events");
    if (!events) return [];
    return Object.keys(events).filter((type) => CLICK_EVENTS.has(type)).flatMap((type) => events[type] ?? []);
  } catch {
    return [];
  }
};
var hasJQueryClick = (element) => {
  const jquery = getJQuery();
  if (typeof jquery?._data !== "function") return false;
  return readJQueryClicks(jquery, element).some(
    (handler) => !handler.selector
  );
};
var readDelegatedClicks = (owner) => {
  const jquery = getJQuery();
  if (typeof jquery?._data !== "function") return [];
  const hosts = [owner, ...Array.from(owner.querySelectorAll("*"))];
  return hosts.flatMap(
    (host) => readJQueryClicks(jquery, host).flatMap(
      (handler) => handler.selector ? [{ host, selector: handler.selector }] : []
    )
  );
};
var matchesSafely = (element, selector) => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};
var hasDelegatedClick = (element) => {
  const time = Date.now();
  if (time - delegatedReadAt > DELEGATION_CACHE_MS) {
    delegatedClicks = readDelegatedClicks(element.ownerDocument);
    delegatedReadAt = time;
  }
  return delegatedClicks.some(
    (entry) => entry.host.contains(element) && matchesSafely(element, entry.selector)
  );
};
var hasHandlerAttribute = (element) => HANDLER_ATTRIBUTES.some(
  (name) => element.hasAttribute(name)
) || STIMULUS_CLICK.test(element.getAttribute("data-action") ?? "");
var hasFrameworkClick = (element) => {
  const propsKey = Object.keys(element).find(
    (key) => key.startsWith("__reactProps$") || key.startsWith("__reactEventHandlers$")
  );
  if (propsKey) {
    const props = element[propsKey];
    if (typeof props?.onClick === "function") return true;
  }
  if (typeof element.$$click === "function")
    return true;
  const vueInvokers = element._vei;
  return vueInvokers !== void 0 && "onClick" in vueInvokers;
};
var isReactEventRoot = (element) => Object.keys(element).some(
  (key) => key.startsWith("_reactListening") || key.startsWith("__reactContainer$") || key === "_reactRootContainer"
);
var startsPointerCursor = (element) => {
  if (window.getComputedStyle(element).cursor !== "pointer") return false;
  const parent = getComposedParent(element);
  return !parent || window.getComputedStyle(parent).cursor !== "pointer";
};
var EMPTY_HANDLER = /^(?:function(?:\s+[\w$]+)?\s*\(\s*\)|\(\s*\)\s*=>)\s*\{\s*\}$/;
var hasOnclickHandler = (element) => {
  const handler = element.onclick;
  return typeof handler === "function" && !EMPTY_HANDLER.test(String(handler).trim());
};
var getClickSignal = (element) => {
  if (element.hasAttribute("onclick") || hasOnclickHandler(element)) {
    return "onclick";
  }
  const role = cleanText(element.getAttribute("role")).toLowerCase();
  if (INTERACTIVE_ROLES.has(role)) return "role";
  if (clickListeners.has(element) && !isReactEventRoot(element)) {
    return "listener";
  }
  if (hasJQueryClick(element)) return "jquery";
  if (hasDelegatedClick(element)) return "delegated";
  if (hasFrameworkClick(element)) return "framework";
  if (hasHandlerAttribute(element)) return "attribute";
  return startsPointerCursor(element) ? "cursor" : null;
};
var holdsOperable = (element) => element.matches(OPERABLE_SELECTOR) || element.querySelector(OPERABLE_SELECTOR) !== null;
var hasOperableInFlatTree = (element) => {
  if (element.shadowRoot?.querySelector(OPERABLE_SELECTOR)) return true;
  const slot = element;
  if (typeof slot.assignedNodes !== "function") return false;
  return slot.assignedNodes({ flatten: true }).some(
    (node) => node.nodeType === 1 && holdsOperable(node)
  );
};
var isKeyboardOperable = (element) => element.hasAttribute("tabindex") || element.matches(NATIVE_FOCUSABLE_SELECTOR) || element.closest(OPERABLE_SELECTOR) !== null || element.querySelector(OPERABLE_SELECTOR) !== null || hasOperableInFlatTree(element);
var SIGNAL_REASONS = {
  onclick: "has an onclick handler",
  role: "has an interactive role",
  listener: "has a click listener",
  jquery: "has a jQuery click handler",
  delegated: "matches a delegated jQuery click handler",
  framework: "has a framework click handler",
  attribute: "has a click behaviour attribute",
  cursor: "shows a pointer cursor"
};
var hasNoBoxToClick = (element) => {
  const page = element.ownerDocument.documentElement.getBoundingClientRect();
  return page.width > 0 && page.height > 0 && getPointerTarget(element).state === "empty";
};
var CONTENT_SELECTOR = "img, svg, canvas, video, audio, picture, object, embed, iframe, input, select, textarea, button, [aria-label], [aria-labelledby], [title], [role]";
var paintsContent = (element) => {
  if (window.getComputedStyle(element).backgroundImage.includes("url(")) {
    return true;
  }
  return ["::before", "::after"].some((pseudo) => {
    const content = window.getComputedStyle(element, pseudo).content;
    return content !== "" && content !== "none" && content !== "normal" && content !== '""';
  });
};
var isBareSurface = (element) => {
  if (cleanText(element.textContent) !== "") return false;
  if (element.matches(CONTENT_SELECTOR)) return false;
  if (element.querySelector(CONTENT_SELECTOR)) return false;
  if (paintsContent(element)) return false;
  return !Array.from(element.querySelectorAll("*")).some(paintsContent);
};
var keyboardFindings = (element) => {
  if (element.matches(POINTER_EXEMPT_SELECTOR)) return [];
  if (element.getAttribute("aria-disabled") === "true") return [];
  if (isKeyboardOperable(element)) return [];
  const signal = getClickSignal(element);
  if (!signal) return [];
  if (hasNoBoxToClick(element) || isBareSurface(element)) return [];
  const isCertain = signal !== "cursor";
  return [
    {
      element,
      guideline: "2.1.1",
      criterion: "Keyboard",
      severity: isCertain ? "Critical" : "Moderate",
      message: isCertain ? `Clickable ${describeElementTag(element)} cannot be reached with the keyboard (it ${SIGNAL_REASONS[signal]})` : `${describeElementTag(element)} looks clickable (it ${SIGNAL_REASONS[signal]}) but cannot be reached with the keyboard`,
      recommendation: 'Use a <button> or <a href>, or add tabindex="0" and handle the Enter and Space keys.'
    }
  ];
};

// src/rules/structure.ts
var LANGUAGE_TAG2 = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;
var GENERIC_LINK_TEXTS = /* @__PURE__ */ new Set([
  "click here",
  "here",
  "more",
  "read more",
  "learn more",
  "details",
  "link",
  "continue",
  "\u05DB\u05D0\u05DF",
  "\u05DC\u05D7\u05E5 \u05DB\u05D0\u05DF",
  "\u05DC\u05D7\u05E6\u05D5 \u05DB\u05D0\u05DF",
  "\u05E2\u05D5\u05D3",
  "\u05E7\u05E8\u05D0 \u05E2\u05D5\u05D3",
  "\u05E7\u05E8\u05D0\u05D5 \u05E2\u05D5\u05D3",
  "\u05DC\u05DE\u05D9\u05D3\u05E2 \u05E0\u05D5\u05E1\u05E3",
  "\u05DC\u05E4\u05E8\u05D8\u05D9\u05DD",
  "\u05DC\u05E4\u05E8\u05D8\u05D9\u05DD \u05E0\u05D5\u05E1\u05E4\u05D9\u05DD",
  "\u05DC\u05D4\u05DE\u05E9\u05DA",
  "\u05D4\u05DE\u05E9\u05DA"
]);
var LINK_CONTEXT_SELECTOR = "p, li, td, th, dd, dt, figcaption, blockquote, h1, h2, h3, h4, h5, h6";
var LABELLED_FIELD_SELECTOR = 'select, textarea, input:not([type="hidden"]):not([type="submit"]):not([type="reset"]):not([type="button"]):not([type="image"])';
var PAUSE_CONTROL = /pause|stop|play|עצור|השהה|הפסק|הפעל/i;
var AUTOPLAY_CAROUSEL_SELECTOR = '[data-bs-ride="carousel"], [data-ride="carousel"], [data-autoplay="true"], [data-autoplay="1"], [data-slick*="\\"autoplay\\":true"]';
var KNOWN_ROLES = new Set(
  "alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox comment complementary contentinfo definition deletion dialog directory document emphasis feed figure form generic grid gridcell group heading img image insertion link list listbox listitem log main mark marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong subscript suggestion superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem".split(
    " "
  )
);
var isExposed = (element) => !isHiddenFromAssistiveTechnology(element);
var describe = describeElementTag;
var checkPageTitle = (owner) => cleanText(owner.title) !== "" ? [] : [
  {
    element: owner.documentElement,
    guideline: "2.4.2",
    criterion: "Page Titled",
    severity: "Critical",
    message: "Page has no title",
    recommendation: "Add a <title> in the head that names the page and the site."
  }
];
var checkPageLanguage = (owner) => {
  const lang = cleanText(owner.documentElement.getAttribute("lang"));
  if (LANGUAGE_TAG2.test(lang)) return [];
  return [
    {
      element: owner.documentElement,
      guideline: "3.1.1",
      criterion: "Language of Page",
      severity: "Critical",
      message: lang ? `Page language "${lang}" is not a valid language tag` : "Page has no lang attribute on the html element",
      recommendation: 'Set the page language on the html element, for example lang="he" or lang="en", so a screen reader uses the right voice.'
    }
  ];
};
var checkTimedRefresh = (owner) => Array.from(owner.querySelectorAll('meta[http-equiv="refresh" i]')).filter(
  (meta) => parseFloat(meta.getAttribute("content") ?? "0") > 0
).map((meta) => ({
  element: meta,
  guideline: "2.2.1",
  criterion: "Timing Adjustable",
  severity: "Moderate",
  message: "Page refreshes or redirects itself after a time limit",
  recommendation: "Remove the timed meta refresh, or let the user turn it off or extend it."
}));
var checkBypassBlocks = (owner) => {
  const hasLandmark = owner.querySelector("main, [role='main']") !== null;
  const hasHeading = owner.querySelector("h1, h2, h3, h4, h5, h6, [role='heading']") !== null;
  const hasSkipLink = Array.from(
    owner.querySelectorAll("a[href^='#']")
  ).slice(0, 5).some((link) => {
    const id = (link.getAttribute("href") ?? "").slice(1);
    return id !== "" && owner.getElementById(id) !== null;
  });
  if (hasLandmark || hasHeading || hasSkipLink) return [];
  return [
    {
      element: owner.documentElement,
      guideline: "2.4.1",
      criterion: "Bypass Blocks",
      severity: "Moderate",
      message: "Page has no skip link, main landmark or headings to jump past repeated content",
      recommendation: "Add a skip link as the first focusable element, wrap the main content in <main>, or structure the page with headings."
    }
  ];
};
var checkDuplicateIds = (elements) => {
  const groups = /* @__PURE__ */ new Map();
  for (const element of elements) {
    const id = element.getAttribute("id");
    if (!id) continue;
    const root = element.getRootNode();
    const ids = groups.get(root) ?? /* @__PURE__ */ new Map();
    groups.set(root, ids);
    ids.set(id, [...ids.get(id) ?? [], element]);
  }
  const findings = [];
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
        recommendation: "Give every element a unique id. Labels, ARIA references and in-page links reach only the first element with a duplicated id."
      });
    }
  }
  return findings;
};
var headingFindings = (element) => {
  const isHeading = /^h[1-6]$/.test(tagOf(element)) || element.getAttribute("role") === "heading";
  if (!isHeading || getAccessibleName(element) !== "") return [];
  return [
    {
      element,
      guideline: "1.3.1",
      criterion: "Info and Relationships",
      severity: "Moderate",
      message: `Heading ${describe(element)} is empty`,
      recommendation: "Give the heading text, or remove the heading element if it is only used for spacing."
    }
  ];
};
var tableFindings = (element) => {
  if (tagOf(element) !== "table") return [];
  const role = element.getAttribute("role");
  if (role === "presentation" || role === "none") return [];
  const table = element;
  const rows = table.rows?.length ?? 0;
  const columns = table.rows?.[0]?.cells.length ?? 0;
  if (rows < 2 || columns < 2) return [];
  if (element.querySelector(
    "th, [scope], [headers], [role='columnheader'], [role='rowheader']"
  )) {
    return [];
  }
  return [
    {
      element,
      guideline: "1.3.1",
      criterion: "Info and Relationships",
      severity: "Moderate",
      message: "Data table has no header cells",
      recommendation: 'Mark the header cells with <th scope="col"> or <th scope="row">. For a table used only for layout, add role="presentation".'
    }
  ];
};
var listFindings = (element) => {
  if (tagOf(element) !== "li") return [];
  const parent = getComposedParent(element);
  const parentRole = parent?.getAttribute("role") ?? "";
  const isInList = parent !== null && (["ul", "ol", "menu"].includes(tagOf(parent)) || [
    "list",
    "menu",
    "menubar",
    "tablist",
    "listbox",
    "tree",
    "group"
  ].includes(parentRole));
  if (isInList || element.hasAttribute("role")) return [];
  return [
    {
      element,
      guideline: "1.3.1",
      criterion: "Info and Relationships",
      severity: "Moderate",
      message: "List item is not inside a list",
      recommendation: "Put the <li> directly inside a <ul> or <ol>."
    }
  ];
};
var roleFindings = (element) => {
  const role = cleanText(element.getAttribute("role")).toLowerCase();
  if (!role) return [];
  const isKnown = role.split(" ").some(
    (token) => KNOWN_ROLES.has(token) || token.startsWith("doc-")
  );
  if (isKnown) return [];
  return [
    {
      element,
      guideline: "4.1.2",
      criterion: "Name, Role, Value",
      severity: "Moderate",
      message: `role="${role}" is not a WAI-ARIA role`,
      recommendation: "Use a role defined by WAI-ARIA, or remove the attribute so the element keeps its native role."
    }
  ];
};
var frameFindings = (element) => {
  if (tagOf(element) !== "iframe" || getAccessibleName(element) !== "")
    return [];
  return [
    {
      element,
      guideline: "4.1.2",
      criterion: "Name, Role, Value",
      severity: "Moderate",
      message: "Frame <iframe> has no accessible name",
      recommendation: "Add a title attribute that says what the frame contains."
    }
  ];
};
var HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6, [role='heading']";
var LINK_CONTEXT_DEPTH = 5;
var DOCUMENT_POSITION_PRECEDING2 = 2;
var hasLinkContext = (element) => {
  const block = element.closest(LINK_CONTEXT_SELECTOR);
  if (block && cleanText(block.textContent) !== cleanText(element.textContent)) {
    return true;
  }
  let ancestor = element.parentElement;
  for (let depth = 0; ancestor && depth < LINK_CONTEXT_DEPTH && !["body", "main"].includes(tagOf(ancestor)); depth++) {
    const heading = ancestor.querySelector(HEADING_SELECTOR);
    if (heading && (element.compareDocumentPosition(heading) & DOCUMENT_POSITION_PRECEDING2) !== 0) {
      return true;
    }
    ancestor = ancestor.parentElement;
  }
  return false;
};
var linkFindings = (element) => {
  if (tagOf(element) !== "a" || !element.hasAttribute("href")) return [];
  const name = getAccessibleName(element);
  if (!GENERIC_LINK_TEXTS.has(
    name.toLowerCase().replace(/[.…»›>]+$/, "").trim()
  )) {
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
      recommendation: "Write link text that describes the destination, or add an aria-label that does, for example 'Read more about volunteering'."
    }
  ];
};
var labelFindings = (element) => {
  if (!element.matches(LABELLED_FIELD_SELECTOR)) return [];
  const source = computeAccessibleName(element).source;
  if (source !== "placeholder" && source !== "title") return [];
  return [
    {
      element,
      guideline: "3.3.2",
      criterion: "Labels or Instructions",
      severity: "Moderate",
      message: `Form field <${tagOf(element)}> is labelled only by its ${source}`,
      recommendation: "Add a visible <label> for the field. A placeholder disappears when the user types and a title is shown only on mouse hover."
    }
  ];
};
var mediaFindings = (element) => {
  const tag = tagOf(element);
  const findings = [];
  if (tag === "marquee" || tag === "blink") {
    findings.push({
      element,
      guideline: "2.2.2",
      criterion: "Pause, Stop, Hide",
      severity: "Critical",
      message: `<${tag}> content moves and cannot be paused`,
      recommendation: "Replace the element with static content."
    });
  }
  if (tag !== "video" && tag !== "audio") return findings;
  const media = element;
  const autoplays = element.hasAttribute("autoplay");
  const hasControls = element.hasAttribute("controls");
  const isMuted = element.hasAttribute("muted") || media.muted === true;
  if (autoplays && !hasControls && !isMuted) {
    findings.push({
      element,
      guideline: "1.4.2",
      criterion: "Audio Control",
      severity: "Critical",
      message: `<${tag}> plays sound automatically and has no controls`,
      recommendation: "Remove autoplay, or add the controls attribute so the user can pause or mute it."
    });
  }
  if (tag === "video" && autoplays && !hasControls) {
    findings.push({
      element,
      guideline: "2.2.2",
      criterion: "Pause, Stop, Hide",
      severity: "Moderate",
      message: "<video> plays automatically and has no controls",
      recommendation: "Add the controls attribute or a pause button, unless the video stops by itself within 5 seconds."
    });
  }
  if (tag === "video" && !isMuted && !element.querySelector("track[kind='captions'], track[kind='subtitles']")) {
    findings.push({
      element,
      guideline: "1.2.2",
      criterion: "Captions (Prerecorded)",
      severity: "Moderate",
      message: "<video> has no captions track",
      recommendation: 'Add <track kind="captions"> with the spoken content, unless the video has no sound or the captions are burned into the picture.'
    });
  }
  return findings;
};
var isBackgroundAudio = (element) => tagOf(element) === "audio" && !element.hasAttribute("controls");
var carouselFindings = (element) => {
  if (!element.matches(AUTOPLAY_CAROUSEL_SELECTOR)) return [];
  const hasPauseControl2 = Array.from(
    element.querySelectorAll("button, a[href], [role='button']")
  ).some(
    (control) => PAUSE_CONTROL.test(
      `${getAccessibleName(control)} ${control.getAttribute("class") ?? ""}`
    )
  );
  if (hasPauseControl2) return [];
  return [
    {
      element,
      guideline: "2.2.2",
      criterion: "Pause, Stop, Hide",
      severity: "Moderate",
      message: "Carousel advances automatically and has no pause control",
      recommendation: "Add a pause button to the carousel, or turn off automatic sliding."
    }
  ];
};
var ELEMENT_CHECKS = [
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
  languageFindings
];
var runStructureChecks = (root = document, includeShadowDOM = true, checksPage = true) => {
  const elements = includeShadowDOM ? querySelectorAllWithShadow("*", root) : Array.from(root.querySelectorAll("*"));
  const findings = [];
  const owner = checksPage && root instanceof Document ? root : null;
  if (owner?.documentElement) {
    findings.push(
      ...checkPageTitle(owner),
      ...checkPageLanguage(owner),
      ...checkTimedRefresh(owner),
      ...checkBypassBlocks(owner),
      ...checkViewportZoom(owner)
    );
  }
  findings.push(...checkDuplicateIds(elements));
  for (const element of elements) {
    if (!element.closest("body") && !(element.getRootNode() instanceof ShadowRoot)) {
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

// src/rules/criteria.ts
var VERSION_ORDER = ["2.0", "2.1", "2.2"];
var LEVEL_ORDER = ["A", "AA", "AAA"];
var DEFAULT_CONFORMANCE_TARGET = {
  version: "2.2",
  level: "AAA"
};
var WCAG_CRITERIA = {
  "1.1.1": {
    id: "1.1.1",
    name: "Non-text Content",
    level: "A",
    introducedIn: "2.0"
  },
  "1.2.2": {
    id: "1.2.2",
    name: "Captions (Prerecorded)",
    level: "A",
    introducedIn: "2.0"
  },
  "1.3.1": {
    id: "1.3.1",
    name: "Info and Relationships",
    level: "A",
    introducedIn: "2.0"
  },
  "1.4.2": {
    id: "1.4.2",
    name: "Audio Control",
    level: "A",
    introducedIn: "2.0"
  },
  "1.4.3": {
    id: "1.4.3",
    name: "Contrast (Minimum)",
    level: "AA",
    introducedIn: "2.0"
  },
  "1.4.4": {
    id: "1.4.4",
    name: "Resize Text",
    level: "AA",
    introducedIn: "2.0"
  },
  "2.1.1": {
    id: "2.1.1",
    name: "Keyboard",
    level: "A",
    introducedIn: "2.0"
  },
  "2.2.1": {
    id: "2.2.1",
    name: "Timing Adjustable",
    level: "A",
    introducedIn: "2.0"
  },
  "2.2.2": {
    id: "2.2.2",
    name: "Pause, Stop, Hide",
    level: "A",
    introducedIn: "2.0"
  },
  "2.4.1": {
    id: "2.4.1",
    name: "Bypass Blocks",
    level: "A",
    introducedIn: "2.0"
  },
  "2.4.2": {
    id: "2.4.2",
    name: "Page Titled",
    level: "A",
    introducedIn: "2.0"
  },
  "2.4.3": {
    id: "2.4.3",
    name: "Focus Order",
    level: "A",
    introducedIn: "2.0"
  },
  "2.4.4": {
    id: "2.4.4",
    name: "Link Purpose (In Context)",
    level: "A",
    introducedIn: "2.0"
  },
  "2.4.6": {
    id: "2.4.6",
    name: "Headings and Labels",
    level: "AA",
    introducedIn: "2.0"
  },
  "2.4.7": {
    id: "2.4.7",
    name: "Focus Visible",
    level: "AA",
    introducedIn: "2.0"
  },
  "2.4.13": {
    id: "2.4.13",
    name: "Focus Appearance",
    level: "AAA",
    introducedIn: "2.2"
  },
  "2.5.8": {
    id: "2.5.8",
    name: "Target Size (Minimum)",
    level: "AA",
    introducedIn: "2.2"
  },
  "3.1.1": {
    id: "3.1.1",
    name: "Language of Page",
    level: "A",
    introducedIn: "2.0"
  },
  "3.1.2": {
    id: "3.1.2",
    name: "Language of Parts",
    level: "AA",
    introducedIn: "2.0"
  },
  "3.3.2": {
    id: "3.3.2",
    name: "Labels or Instructions",
    level: "A",
    introducedIn: "2.0"
  },
  "4.1.1": {
    id: "4.1.1",
    name: "Parsing",
    level: "A",
    introducedIn: "2.0",
    removedIn: "2.2"
  },
  "4.1.2": {
    id: "4.1.2",
    name: "Name, Role, Value",
    level: "A",
    introducedIn: "2.0"
  }
};
var getWCAGCriterion = (guideline) => guideline !== void 0 && Object.prototype.hasOwnProperty.call(WCAG_CRITERIA, guideline) ? WCAG_CRITERIA[guideline] : void 0;
var resolveConformanceTarget = (target) => {
  const version = target?.version;
  const level = target?.level;
  return {
    version: version !== void 0 && VERSION_ORDER.includes(version) ? version : DEFAULT_CONFORMANCE_TARGET.version,
    level: level !== void 0 && LEVEL_ORDER.includes(level) ? level : DEFAULT_CONFORMANCE_TARGET.level
  };
};
var isWithinConformanceTarget = (guideline, target) => {
  const criterion = getWCAGCriterion(guideline);
  if (!criterion) return true;
  if (criterion.removedIn && VERSION_ORDER.indexOf(target.version) >= VERSION_ORDER.indexOf(criterion.removedIn)) {
    return false;
  }
  return VERSION_ORDER.indexOf(criterion.introducedIn) <= VERSION_ORDER.indexOf(target.version) && LEVEL_ORDER.indexOf(criterion.level) <= LEVEL_ORDER.indexOf(target.level);
};
var describeConformanceTarget = (target) => `WCAG ${target.version} ${target.level}`;
var describeBeyondTarget = (guideline, target) => {
  const criterion = getWCAGCriterion(guideline);
  if (!criterion) return "";
  return criterion.removedIn && VERSION_ORDER.indexOf(target.version) >= VERSION_ORDER.indexOf(criterion.removedIn) ? `Not required for ${describeConformanceTarget(target)}: ${criterion.id} ${criterion.name} was removed in WCAG ${criterion.removedIn}.` : `Not required for ${describeConformanceTarget(target)}: ${criterion.id} ${criterion.name} is a level ${criterion.level} criterion introduced in WCAG ${criterion.introducedIn}.`;
};

// src/rules/motion.ts
var MOVING_REGION_SELECTOR = '[aria-roledescription="carousel" i], [class*="carousel" i], [class*="slider" i], [class*="swiper" i], [class*="slick" i], [class*="marquee" i], [class*="ticker" i], [class*="slideshow" i]';
var PAUSE_CONTROL2 = /pause|stop|play|עצור|השהה|הפסק|הפעל/i;
var CLIPPING_OVERFLOW = /hidden|clip/;
var SAMPLED_DESCENDANTS = 12;
var MIN_MOTION_SPAN_MS = 5e3;
var MIN_REGION_WIDTH_PX = 200;
var MIN_REGION_HEIGHT_PX = 40;
var OVERFLOW_FACTOR = 1.5;
var MAX_REGIONS = 30;
var DEFAULT_SAMPLE_INTERVAL_MS = 1e3;
var DEFAULT_MAX_SAMPLES = 30;
var INTERACTION_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "scroll"
];
var readSignature = (region) => {
  const origin = region.getBoundingClientRect();
  return Array.from(region.querySelectorAll("*")).slice(0, SAMPLED_DESCENDANTS).map((element) => {
    const rect = element.getBoundingClientRect();
    return `${Math.round(rect.left - origin.left)},${Math.round(rect.top - origin.top)},${element.getAttribute("class") ?? ""}`;
  }).join(";");
};
var hasPauseControl = (region) => Array.from(
  (region.parentElement ?? region).querySelectorAll(
    "button, a[href], [role='button']"
  )
).some(
  (control) => PAUSE_CONTROL2.test(
    `${getAccessibleName(control)} ${control.getAttribute("class") ?? ""}`
  )
);
var clipsWiderContent = (element) => {
  if (element.childElementCount === 0) return false;
  const overflowsX = element.scrollWidth > element.clientWidth * OVERFLOW_FACTOR;
  const overflowsY = element.scrollHeight > element.clientHeight * OVERFLOW_FACTOR;
  if (!overflowsX && !overflowsY) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width < MIN_REGION_WIDTH_PX || rect.height < MIN_REGION_HEIGHT_PX) {
    return false;
  }
  const style = window.getComputedStyle(element);
  return overflowsX && CLIPPING_OVERFLOW.test(style.overflowX) || overflowsY && CLIPPING_OVERFLOW.test(style.overflowY);
};
var isMoving = (state) => state.firstChangeAt !== null && state.lastChangeAt - state.firstChangeAt >= MIN_MOTION_SPAN_MS;
var describeMotion = (region) => ({
  element: region,
  guideline: "2.2.2",
  criterion: "Pause, Stop, Hide",
  severity: "Moderate",
  message: "Content keeps moving by itself for more than 5 seconds and has no pause control",
  recommendation: "Add a pause button next to the moving content, or turn off automatic movement."
});
var createMotionTracker = (options = {}) => {
  const now = options.now ?? (() => Date.now());
  const sampleIntervalMs = options.sampleIntervalMs ?? DEFAULT_SAMPLE_INTERVAL_MS;
  const maxSamples = options.maxSamples ?? DEFAULT_MAX_SAMPLES;
  let states = /* @__PURE__ */ new Map();
  let examined = /* @__PURE__ */ new WeakMap();
  let timer = null;
  let samplesLeft = 0;
  let hasInteracted = false;
  const onInteraction = () => {
    hasInteracted = true;
  };
  const canListen = typeof window !== "undefined" && typeof window.addEventListener === "function";
  if (canListen) {
    for (const type of INTERACTION_EVENTS) {
      window.addEventListener(type, onInteraction, {
        capture: true,
        passive: true
      });
    }
  }
  const stopTimer = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const observe = (region) => {
    const signature = readSignature(region);
    const known = states.get(region);
    const state = known ?? {
      signature,
      firstChangeAt: null,
      lastChangeAt: 0,
      isAnnounced: false
    };
    if (known && known.signature !== signature && !hasInteracted) {
      const time = now();
      state.firstChangeAt ??= time;
      state.lastChangeAt = time;
    }
    state.signature = signature;
    states.set(region, state);
    return state;
  };
  const sample = () => {
    let hasNews = false;
    for (const region of Array.from(states.keys())) {
      if (!region.isConnected) {
        states.delete(region);
        continue;
      }
      const state = observe(region);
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
  const isCandidate = (element) => {
    const known = examined.get(element);
    if (known !== void 0) return known;
    const result = element.matches(MOVING_REGION_SELECTOR) || clipsWiderContent(element);
    examined.set(element, result);
    return result;
  };
  const findRegions = (root) => {
    const regions = [];
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (regions.length >= MAX_REGIONS) break;
      if (!isCandidate(element)) continue;
      if (regions.some((region) => region.contains(element)))
        continue;
      if (computeElementRendered(element)) regions.push(element);
    }
    return regions;
  };
  const check = (root) => {
    const findings = [];
    let hasNewRegion = false;
    for (const region of findRegions(root)) {
      hasNewRegion ||= !states.has(region);
      const state = observe(region);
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
  const dispose = () => {
    stopTimer();
    states = /* @__PURE__ */ new Map();
    examined = /* @__PURE__ */ new WeakMap();
    if (!canListen) return;
    for (const type of INTERACTION_EVENTS) {
      window.removeEventListener(type, onInteraction, { capture: true });
    }
  };
  return { check, sample, dispose };
};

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
  mutationDebounceMs: AR_CONFIG.MUTATION_OBSERVER_DEBOUNCE_MILLISECONDS,
  conformanceTarget: {},
  reportBeyondTarget: true,
  probeFocus: true,
  waitForMotion: true,
  checkPage: true,
  trackListeners: true
};
var applyConformanceTarget = (issues, target, reportsBeyondTarget) => {
  const kept = [];
  for (const issue of issues) {
    const version = getWCAGCriterion(
      issue.wcagGuideline
    )?.introducedIn;
    if (version) issue.wcagVersion = version;
    if (isWithinConformanceTarget(issue.wcagGuideline, target)) {
      kept.push(issue);
      continue;
    }
    if (!reportsBeyondTarget) continue;
    issue.severity = "Info";
    issue.isBeyondTarget = true;
    issue.recommendation = [
      describeBeyondTarget(issue.wcagGuideline, target),
      issue.recommendation ?? ""
    ].filter(Boolean).join(" ");
    kept.push(issue);
  }
  return kept;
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
var REPORT_COLORS = {
  ok: "#2e7d32",
  info: "#1565c0",
  warning: "#f9a825",
  severe: "#ef6c00",
  critical: "#c62828",
  neutral: "#546e7a"
};
var SEVERITY_COLORS = {
  Critical: REPORT_COLORS.critical,
  Moderate: REPORT_COLORS.severe,
  Minor: REPORT_COLORS.warning,
  Info: REPORT_COLORS.info
};
var getWorstOpenColor = (issues) => {
  for (const severity of SEVERITY_ORDER) {
    const isOpen = issues.some(
      (issue) => issue.severity === severity && !issue.isAutofixed && issue.isBeyondTarget !== true
    );
    if (isOpen) return SEVERITY_COLORS[severity];
  }
  return REPORT_COLORS.ok;
};
var MAX_RESCAN_BACKOFF_STEPS = 4;
var USER_INPUT_EVENTS = ["pointerdown", "keydown"];
var RESCAN_MAX_WAIT_FACTOR = 2;
var MOTION_SAMPLE_GAP_MS = 50;
var MOTION_SETTLE_POLL_MS = 100;
var MOTION_SETTLE_MAX_POLLS = 10;
var MOTION_SAMPLE_LIMIT = 400;
var BACKDROP_IMAGE_TIMEOUT_MS = 1500;
var WCAG_PRINCIPLE_NAMES = {
  "1": "Perceivable",
  "2": "Operable",
  "3": "Understandable",
  "4": "Robust"
};
var HIDDEN_REFERENCE_NOTE = "The element is hidden from assistive technology right now, so this matters once it is shown.";
var groupSameIssues = (issues) => {
  const buckets = /* @__PURE__ */ new Map();
  for (const issue of issues) {
    const key = [
      issue.wcagGuideline ?? "",
      issue.message,
      issue.recommendation ?? ""
    ].join("\n");
    const bucket = buckets.get(key);
    if (bucket) bucket.push(issue);
    else buckets.set(key, [issue]);
  }
  return [...buckets.values()].sort(
    (a, b) => (a[0].wcagGuideline ?? "").localeCompare(
      b[0].wcagGuideline ?? "",
      void 0,
      { numeric: true }
    )
  );
};
var logElements = (issue) => {
  const elements = [
    ...issue.element ? [issue.element] : [],
    ...issue.relatedElements ?? []
  ];
  elements.forEach((element, index) => {
    console.log(
      elements.length > 1 ? `%cElement ${index + 1} of ${elements.length}:` : "%cElement:",
      "font-style:italic;",
      element
    );
  });
};
var hasRunningTransitions = (root) => {
  const owner = root instanceof Document ? root : root.ownerDocument;
  if (!owner || typeof owner.getAnimations !== "function" || typeof CSSTransition === "undefined") {
    return false;
  }
  return owner.getAnimations().some(
    (animation) => animation instanceof CSSTransition && animation.playState === "running"
  );
};
var MOTION_SELECTOR = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [tabindex]';
var readTargetPositions = (root) => {
  const offsetX = window.scrollX || 0;
  const offsetY = window.scrollY || 0;
  return Array.from(root.querySelectorAll(MOTION_SELECTOR)).slice(0, MOTION_SAMPLE_LIMIT).map((element) => {
    const rect = element.getBoundingClientRect();
    return `${Math.round(rect.left + offsetX)},${Math.round(rect.top + offsetY)}`;
  }).join(";");
};
var hasLayout = (root) => {
  const owner = root instanceof Document ? root : root.ownerDocument;
  if (!owner?.documentElement) return false;
  const rect = owner.documentElement.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};
var pause = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});
var waitForMotionToSettle = async (root) => {
  if (!hasLayout(root)) return;
  for (let poll = 0; poll < MOTION_SETTLE_MAX_POLLS; poll++) {
    const before = readTargetPositions(root);
    await pause(MOTION_SAMPLE_GAP_MS);
    if (!hasRunningTransitions(root) && readTargetPositions(root) === before) {
      return;
    }
    await pause(MOTION_SETTLE_POLL_MS);
  }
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
  quietRescans = 0;
  requestRescan = null;
  userInputListener = null;
  motionTracker = createMotionTracker({
    onMotion: () => {
      this.requestRescan?.();
    }
  });
  constructor(options = {}) {
    this.options = { ...defaultOptions, ...options };
    if (this.options.trackListeners) trackClickListeners();
  }
  getIssues() {
    return this.issues.map(cloneIssue);
  }
  async scan(root = document) {
    return this.runScan(root, false);
  }
  async runScan(root, isRescan) {
    if (this.options.waitForMotion) await waitForMotionToSettle(root);
    setFocusProbeEnabled(this.options.probeFocus);
    setShadowDepthLimit(this.options.maxShadowDepth);
    const startTime = performance.now();
    const gathered = [];
    const target = resolveConformanceTarget(
      this.options.conformanceTarget
    );
    const report = {
      issues: [],
      newIssues: [],
      resolvedIssues: [],
      autoFixedIssues: [],
      totalIssues: 0,
      autoFixedCount: 0,
      unresolvedCount: 0,
      beyondTargetCount: 0,
      conformanceTarget: target,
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
          `color: ${REPORT_COLORS.info}`
        );
      }
    }
    report.ariaValidation = validateARIAReferences(
      root,
      this.options.includeShadowDOM
    );
    this.collectARIAReferenceIssues(report.ariaValidation, gathered);
    this.collectUnknownARIAAttributes(root, report, gathered);
    report.wcag22Results = await this.runTargetChecks(root);
    const targetResults = report.wcag22Results.filter(
      (result) => isWithinConformanceTarget(result.wcagGuideline, target)
    );
    if (this.options.autoFix) {
      autoFixWCAG22Results(targetResults, {
        includeAAA: this.options.autoFixAAA,
        targetSize: this.options.autoFixTargetSize
      });
    }
    const wcag22Issues = convertToAccessibilityIssues(report.wcag22Results);
    for (const issue of wcag22Issues) {
      gathered.push(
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
    report.keyboardResults = runKeyboardChecks(
      root,
      this.options.includeShadowDOM
    );
    report.contentResults = await this.runContentChecksWithImages(root);
    report.structureResults = this.runStructure(root);
    this.collectCheckIssues(
      [
        ...report.keyboardResults,
        ...report.contentResults,
        ...report.structureResults
      ],
      gathered
    );
    const collected = applyConformanceTarget(
      gathered,
      target,
      this.options.reportBeyondTarget
    );
    const changes = compareIssues(this.hasScanned ? this.issues : [], collected);
    const isUnchangedRescan = isRescan && changes.newIssues.length === 0 && changes.resolvedIssues.length === 0;
    const isRepeatedQuietRescan = isUnchangedRescan && this.quietRescans > 0;
    const logsResults = this.options.logResults && !isRepeatedQuietRescan;
    if (logsResults && !isUnchangedRescan) {
      const summary = getWCAG22Summary(targetResults);
      const fixed = targetResults.filter(
        (r) => !r.passed && r.isAutofixed === true
      ).length;
      const open = summary.failed - fixed;
      console.log(
        `%c[${describeConformanceTarget(target)}] ${summary.total} focus and target size checks: ${summary.passed} passed, ${fixed} fixed, ${open} still failing`,
        `color: ${open > 0 ? REPORT_COLORS.severe : REPORT_COLORS.info}`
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
    report.beyondTargetCount = report.issues.filter(
      (i) => i.isBeyondTarget === true
    ).length;
    report.unresolvedCount = report.issues.filter(
      (i) => !i.isAutofixed && i.isBeyondTarget !== true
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
    if (logsResults) {
      if (isRescan) {
        this.logChangeReport(report);
      } else {
        this.logReport(report);
      }
    }
    return report;
  }
  collectCheckIssues(results, gathered) {
    for (const result of results) {
      if (result.passed) continue;
      const issue = createIssue(
        result.severity,
        result.message,
        result.element,
        result.recommendation,
        WCAG_PRINCIPLE_NAMES[result.wcagGuideline.charAt(0)],
        result.wcagGuideline,
        false,
        result.wcagLevel
      );
      if (result.relatedElements) {
        issue.relatedElements = result.relatedElements;
      }
      gathered.push(issue);
    }
  }
  runStructure(root) {
    return [
      ...runStructureChecks(
        root,
        this.options.includeShadowDOM,
        this.options.checkPage
      ),
      ...this.motionTracker.check(root)
    ];
  }
  async runContentChecksWithImages(root) {
    const results = runContentChecks(
      root,
      this.options.includeShadowDOM
    );
    return await waitForBackdropImages(BACKDROP_IMAGE_TIMEOUT_MS) ? runContentChecks(root, this.options.includeShadowDOM) : results;
  }
  async runTargetChecks(root) {
    const results = runWCAG22Checks(
      root,
      this.options.includeShadowDOM
    );
    return await waitForBackdropImages(BACKDROP_IMAGE_TIMEOUT_MS) ? runWCAG22Checks(root, this.options.includeShadowDOM) : results;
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
      `font-size:1.3em;font-weight:bold;color:${REPORT_COLORS.info};padding:5px;background:#e3f2fd;border-bottom:2px solid ${REPORT_COLORS.info};`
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
      "font-weight:bold;",
      `font-weight:normal;color:${fixedTotal > 0 ? REPORT_COLORS.ok : REPORT_COLORS.neutral};`
    );
    console.log(
      `%cStill Open: %c${openTotal}`,
      "font-weight:bold;",
      `font-weight:bold;color:${getWorstOpenColor(report.issues)};`
    );
    if (report.beyondTargetCount > 0) {
      console.log(
        `%cBeyond ${describeConformanceTarget(report.conformanceTarget)}: %c${report.beyondTargetCount} (listed as Info, not counted as open, not auto-fixed)`,
        `font-weight:bold;color:${REPORT_COLORS.info};`,
        `font-weight:normal;color:${REPORT_COLORS.info};`
      );
    }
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
        `color:${REPORT_COLORS.ok};font-weight:bold;font-size:1.1em;`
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
        `font-weight:bold;color:${REPORT_COLORS.info};`
      );
      return;
    }
    console.log(
      `%c[Rescan] Changes since the previous scan: ${newOpenCount} new open, ${newFixedCount} newly fixed, ${resolvedCount} resolved.`,
      `font-weight:bold;color:${REPORT_COLORS.info};`
    );
    this.logReport(report);
  }
  logAutoFixedGroup(issues) {
    if (issues.length === 0) return;
    console.groupCollapsed(
      `%c Auto-Fixed: ${issues.length} `,
      `color:white;background-color:${REPORT_COLORS.ok};padding:3px 7px;border-radius:3px;font-weight:bold;`
    );
    for (const issue of issues) {
      console.log(`%cFound: %c${issue.message}`, "font-weight:bold;", "");
      logElements(issue);
      if (issue.wcagGuideline)
        console.log(
          `%cWCAG: %c${issue.wcagGuideline} (${issue.wcagLevel})`,
          `font-style:italic;color:${REPORT_COLORS.neutral};`,
          ""
        );
      if (issue.fix) {
        console.log(
          `%cFix: %c${issue.fix.description}`,
          `font-style:italic;color:${REPORT_COLORS.ok};`,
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
      const isHiddenReference = fix === null && isHiddenFromAssistiveTechnology(result.element);
      collected.push(
        createIssue(
          isCollapsedPopupReference || isHiddenReference ? "Minor" : "Moderate",
          result.errorMessage || `Invalid ARIA reference: ${result.attribute}`,
          result.element,
          [
            isHiddenReference ? HIDDEN_REFERENCE_NOTE : "",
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
          `color:${severity === "Minor" ? "black" : "white"};background-color:${SEVERITY_COLORS[severity]};padding:3px 7px;border-radius:3px;font-weight:bold;`
        );
        for (const bucket of groupSameIssues(issues)) {
          const first = bucket[0];
          const criterion = first.wcagGuideline ? `${first.wcagGuideline} (${first.wcagLevel}) \xB7 ` : "";
          const count = bucket.length > 1 ? ` \xB7 ${bucket.length} places` : "";
          console.groupCollapsed(
            `%c${criterion}%c${first.message}%c${count}`,
            `font-weight:bold;color:${REPORT_COLORS.neutral};`,
            "font-weight:normal;",
            "font-weight:bold;"
          );
          if (first.recommendation)
            console.log(
              `%cRecommendation: %c${first.recommendation}`,
              `font-style:italic;color:${REPORT_COLORS.info};`,
              ""
            );
          for (const issue of bucket) logElements(issue);
          console.groupEnd();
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
  clearUserInputListener() {
    if (!this.userInputListener) return;
    for (const type of USER_INPUT_EVENTS) {
      window.removeEventListener(type, this.userInputListener, {
        capture: true
      });
    }
    this.userInputListener = null;
  }
  watchUserInput(listener) {
    this.clearUserInputListener();
    if (typeof window.addEventListener !== "function") return;
    this.userInputListener = listener;
    for (const type of USER_INPUT_EVENTS) {
      window.addEventListener(type, listener, { capture: true, passive: true });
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
    let pendingSince = 0;
    this.quietRescans = 0;
    const scheduleRescan = () => {
      const now = performance.now();
      if (this.mutationDebounceTimeout === null) pendingSince = now;
      this.clearMutationDebounce();
      const backoffSteps = Math.min(
        Math.max(this.quietRescans - 1, 0),
        MAX_RESCAN_BACKOFF_STEPS
      );
      const settleMs = Math.max(this.options.mutationDebounceMs, this.lastScanMs * 3) * 2 ** backoffSteps;
      const latestStart = pendingSince + settleMs * RESCAN_MAX_WAIT_FACTOR;
      this.mutationDebounceTimeout = setTimeout(
        async () => {
          this.mutationDebounceTimeout = null;
          if (this.quietRescans === 0) {
            console.log(
              "%cDOM has changed. Re-running accessibility scan...",
              `color:${REPORT_COLORS.info};font-weight:bold;`
            );
          }
          observer.disconnect();
          isScanning = true;
          let report;
          try {
            report = await this.runScan(root, true);
            this.quietRescans = report.newIssues.length === 0 && report.resolvedIssues.length === 0 ? this.quietRescans + 1 : 0;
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
        Math.max(0, Math.min(now + settleMs, latestStart) - now)
      );
    };
    const observer = new MutationObserver(scheduleRescan);
    this.requestRescan = scheduleRescan;
    this.watchUserInput(() => {
      if (this.quietRescans === 0) return;
      this.quietRescans = 0;
      if (this.mutationDebounceTimeout !== null) scheduleRescan();
    });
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
    this.quietRescans = 0;
    this.requestRescan = null;
    this.clearUserInputListener();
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
var init = (options = {}) => {
  console.log(
    "%c Made by Yaron Koresh ",
    "background:#1565c0;color:white;font-size:1em;font-weight:bold;padding:5px 10px;border-radius:3px;"
  );
  console.log(
    `%c Accessibility Resolver v${VERSION} - ESM Edition `,
    "background:#1565c0;color:white;font-size:0.9em;padding:3px 8px;border-radius:3px;"
  );
  const scanner = new AccessibilityScanner({
    includeShadowDOM: true,
    autoFix: true,
    logResults: true,
    ...options
  });
  scanner.scan().then((report) => {
    const store = (latest) => {
      window.accessibilityScanGlobalResults = latest;
    };
    store(report);
    scanner.setupMutationObserver(store);
    return void 0;
  }).catch((error) => {
    console.error("Accessibility Resolver failed to initialize:", error);
  });
};

// src/auto.ts
var readOptions = () => window.accessibilityResolverOptions ?? {};
var start = () => {
  init(readOptions());
};
if (typeof document !== "undefined") {
  if (readOptions().trackListeners !== false) trackClickListeners();
  if (document.readyState === "complete" || document.readyState === "interactive") {
    setTimeout(start, 0);
  } else {
    document.addEventListener("DOMContentLoaded", start);
  }
}

export { ARIA_ATTRIBUTES, ARIA_ID_REFERENCE_ATTRIBUTES, ARIA_MULTI_ID_REFERENCE_ATTRIBUTES, ARIA_POPUP_REFERENCE_ATTRIBUTES, AR_CONFIG, AccessibilityScanner, DEFAULT_CONFORMANCE_TARGET, VERSION, WCAG_CRITERIA, applyStylesAndLog2 as applyStylesAndLog, autoFixFocusAppearance, autoFixTargetSize, autoFixWCAG22Results, blendColors, captureElementFix, checkBypassBlocks, checkControlName, checkDuplicateIds, checkFocusAppearance, checkFocusStopRendered, checkFocusVisible, checkFocusableInAriaHidden, checkImageAlternative, checkPageLanguage, checkPageTitle, checkPlaceholderContrast, checkPositiveTabindex, checkTargetSize, checkTextContrast, checkTimedRefresh, clearIssues2 as clearIssues, computeAccessibleName, convertToAccessibilityIssues, describeARIATarget, describeConformanceTarget, diffElementSnapshots, escapeHtml, exportIssues2 as exportIssues, findShadowContext, findUnknownARIAAttributes, formatAutoFixChange, generateUniqueElementId, getARIAExpandedState, getAccessibleName, getBackdrop, getClickSignal, getContrastRatioBetweenColors, getDeviceOrientation, getDeviceType, getEffectiveBackgroundColorOfElement, getFormElementsWithShadow, getHeadingElementsWithShadow, getImageElementsWithShadow, getInteractiveElementsWithShadow, getIssues2 as getIssues, getLandmarkElementsWithShadow, getLuminanceFromRgb, getRootNode, getShadowHost, getShadowRoot, getWCAG22Summary, getWCAGCriterion, hasAccessibleNameForElement, hasAriaLabel, hasAriaLabelledby, hasExplicitLabel, hasFigcaption, hasImageAlt, hasImageWithAltInAnchor, hasOpenShadowRoot, hasParentLabel, hasTextOrValue, hasTitleAttr, hslToRgb, init, isInShadowDOM, isTextLargeForWCAG, isVisuallyHidden, isWithinConformanceTarget, logIssue2 as logIssue, originalElementStylesMap, parseCssColorString, querySelectorAllWithShadow, quickScan2 as quickScan, repairARIAReference, repairElementARIAReferences, resolveConformanceTarget, restoreOriginalInlineStyle, rgbToHsl, runContentChecks, runKeyboardChecks, runStructureChecks, runWCAG22Checks, setAttributeAndLog2 as setAttributeAndLog, snapshotElement, stopTrackingClickListeners, storeOriginalInlineStyle, suggestARIATarget, trackClickListeners, traverseShadowDOM, validateARIAReference, validateARIAReferences, validateAriaDescribedby, validateAriaLabelledby, validateElementARIAReferences };
