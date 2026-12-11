const fs = require("fs");

function asString(value) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatBulletLines(items, fallback) {
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : `- ${fallback}`;
}

function humanizeIdentifier(value) {
  return String(value || "").trim().replace(/[-_]+/g, " ");
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;
const HTML_COMMENT_OPEN = "<!--";

function stripHtmlComments(value) {
  let text = asString(value);
  let previous;
  do {
    previous = text;
    text = text.replace(HTML_COMMENT_PATTERN, "");
  } while (text !== previous);
  const unclosed = text.indexOf(HTML_COMMENT_OPEN);
  return unclosed === -1 ? text : text.slice(0, unclosed);
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

function writeText(filePath, content) {
  fs.writeFileSync(filePath, content, "utf8");
}

module.exports = {
  asString,
  escapeRegExp,
  formatBulletLines,
  humanizeIdentifier,
  readJson,
  stripHtmlComments,
  writeJson,
  writeText
};