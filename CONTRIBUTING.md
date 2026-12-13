# Contributing

1. `npm ci`, then `npm run ci` (typecheck, lint + logical-CSS gate, contrast, tests, build) must pass before a PR.
2. Rules that CI enforces: strict TypeScript (no `any`), `core/` has no React imports, every UI string is an i18n key in **both** `en*.ts` and `fa*.ts` (a missing Persian key is a compile error), CSS uses logical properties only, every interactive element has an accessible name and a visible focus ring.
3. Put algorithms in `core/` with unit tests (coverage gate in `vitest.config.ts`); keep React components thin.
4. Architectural changes need an ADR in `docs/adr/`. Do not restyle or rewrite earlier phases without a bug or an ADR.
5. Persian copy: ask a native speaker to review wording changes.
6. Commit messages: imperative, one concern per commit. Security issues: please report privately before opening a public issue.
