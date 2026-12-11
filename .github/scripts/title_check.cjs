const CONVENTIONAL_PREFIX = /^[a-z]+(?:\([^)]*\))?!?:\s*/i;

const PLACEHOLDER_TITLES = new Set([
  "bug fix",
  "bugfix",
  "change",
  "changes",
  "edit",
  "edits",
  "fix",
  "fix bug",
  "fix bugs",
  "fix issue",
  "fixed",
  "fixed bug",
  "fixes",
  "improvements",
  "minor changes",
  "minor fix",
  "minor fixes",
  "misc",
  "new pull request",
  "pr",
  "pull request",
  "quick fix",
  "small changes",
  "small fix",
  "some changes",
  "stuff",
  "test",
  "testing",
  "tests",
  "tweaks",
  "untitled",
  "update",
  "updated",
  "updates",
  "wip",
  "work in progress"
]);

const GENERATED_TITLE_PATTERNS = [
  /^(?:update|create|delete|add|rename)\s+[^\s]+\.[a-z0-9]+$/i,
  /^add files via upload$/i,
  /^patch[-\s]?\d+$/i,
  /^merge (?:branch|pull request|remote-tracking branch)\b/i
];

const MIN_WORDS = 2;
const MAX_LENGTH = 120;

const normalizeTitle = (title) =>
  String(title || "")
    .replace(/\s+/g, " ")
    .trim();

const evaluateTitle = (title) => {
  const normalized = normalizeTitle(title);
  const subject = normalized.replace(CONVENTIONAL_PREFIX, "").trim();
  const words = subject.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word));
  const lowered = subject.toLowerCase().replace(/[.!]+$/, "");
  const reasons = [];

  if (!subject) {
    reasons.push("The title is empty.");
  } else if (!/\p{L}/u.test(subject)) {
    reasons.push("The title has no words.");
  } else if (PLACEHOLDER_TITLES.has(lowered)) {
    reasons.push("The title is a placeholder that does not say what changed.");
  } else if (GENERATED_TITLE_PATTERNS.some((pattern) => pattern.test(subject))) {
    reasons.push("The title is the default GitHub generated for the change.");
  } else if (!subject.includes(" ") && /[-_/]/.test(subject)) {
    reasons.push("The title is a branch name.");
  } else if (words.length < MIN_WORDS) {
    reasons.push(`The title needs at least ${MIN_WORDS} words.`);
  }

  if (normalized.length > MAX_LENGTH) {
    reasons.push(`The title is longer than ${MAX_LENGTH} characters.`);
  }

  return { ok: reasons.length === 0, reasons };
};

const COMMENT_MARKER = "<!-- title-check -->";

const buildComment = (title, reasons) =>
  [
    COMMENT_MARKER,
    "### Pull request title needs more detail",
    `The title **"${title}"** was flagged:`,
    "",
    ...reasons.map((reason) => `- ${reason}`),
    "",
    "Describe what changes and where, for example \"Correct Focus Appearance success criterion\"."
  ].join("\n");

const runTitleCheck = async ({ github, context, core }) => {
  const pullRequest = context.payload.pull_request;
  if (!pullRequest) return;
  if (pullRequest.user?.type === "Bot") return;

  const { owner, repo } = context.repo;
  const issueNumber = pullRequest.number;
  const result = evaluateTitle(pullRequest.title);

  const comments = await github.paginate(github.rest.issues.listComments, {
    owner,
    repo,
    issue_number: issueNumber,
    per_page: 100
  });
  const previous = comments.find(
    (comment) => comment.user?.type === "Bot" && String(comment.body || "").includes(COMMENT_MARKER)
  );

  if (result.ok) {
    if (previous) {
      await github.rest.issues.deleteComment({ owner, repo, comment_id: previous.id });
    }
    return;
  }

  const body = buildComment(pullRequest.title, result.reasons);
  if (previous) {
    await github.rest.issues.updateComment({ owner, repo, comment_id: previous.id, body });
  } else {
    await github.rest.issues.createComment({ owner, repo, issue_number: issueNumber, body });
  }
  core.setFailed(result.reasons.join(" "));
};

module.exports = {
  COMMENT_MARKER,
  buildComment,
  evaluateTitle,
  runTitleCheck
};
