const assert = require("node:assert/strict");
const { test } = require("./javascript_test_harness.cjs");
const { stripHtmlComments } = require("../.github/scripts/autobot/utils.cjs");
const { resolveReleaseImpact } = require("../.github/scripts/autobot/release_impact.cjs");

test("removes plain HTML comments", () => {
  assert.equal(stripHtmlComments("a<!-- hidden -->b"), "ab");
  assert.equal(stripHtmlComments("a<!-- one -->b<!-- two -->c"), "abc");
});

test("leaves no comment opener behind after nested or rebuilt comments", () => {
  for (const input of [
    "<!<!-- x -->-- BREAKING CHANGE: hidden -->",
    "<!-<!-- a -->- BREAKING CHANGE: hidden",
    "text <!-- unclosed BREAKING CHANGE: hidden"
  ]) {
    const output = stripHtmlComments(input);
    assert.equal(output.includes("<!--"), false, input);
    assert.equal(output.includes("BREAKING CHANGE: hidden"), false, input);
  }
});

test("keeps text that follows a closed comment", () => {
  assert.equal(stripHtmlComments("<!--<!-- x -->--> shown"), "--> shown");
});

test("handles empty and non-string input", () => {
  assert.equal(stripHtmlComments(undefined), "");
  assert.equal(stripHtmlComments(null), "");
  assert.equal(stripHtmlComments(""), "");
});

test("release impact still loads with the shared helper", () => {
  assert.equal(typeof resolveReleaseImpact, "function");
});
