# Contributing

## Setup & Checks

* **Node:** `>= 24.0.0` · **PM:** `npm`
* Install: `npm install` (sets up Husky pre-commit hooks — **do not bypass**)
* Verify before PR:

```bash
npm run check
npm run build
```

(`npm run check` runs: `generate-types` → Prettier → ESLint fix → Vitest with coverage)

---

## Coding Rules

Enforced by ESLint:

* **Zero comments:** No `//`, `/* */`, or JSDoc. Use clear names and small atomic functions.
* **Arrow functions only:** No `function` declarations.

```ts
const processData = (data: string): void => { ... };
```

* **Limits:** Single responsibility · Complexity ≤ `30` · Function ≤ `200` lines · File ≤ `500` lines.
* **Errors:** No empty `catch` blocks. Use custom typed errors.

---

## Git Workflow

1. Fork, clone, and run `npm install`.
2. Create a `kebab-case` branch (no direct commits to `main`).
3. Sync with `main`, run `npm run check && npm run build`.
4. Open a PR linking the issue (e.g., `Fixes #142`).

---

## Legal & Conduct

* Keep discussions technical, objective, and respectful.
* By submitting a PR, you certify ownership and grant maintainers an irrevocable, non-exclusive, transferable, royalty-free license to use, modify, distribute, and relicense your code.
* Maintainers reserve the right to reject PRs that don't fit the project's direction or standards.