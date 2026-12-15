# 1. Monorepo tooling and internal packages without a build step

- Status: accepted
- Date: 2026-12-16

## Context

The project is a pnpm monorepo (`packages/core`, `packages/data`, `apps/web`, later the agents).
`@scout/core` must run both in the browser (web app) and in Node (data scripts, Arena agent).
This is a small hobby project, so the setup should stay simple.

## Decision

- **Internal packages export TypeScript source.** `@scout/core` has
  `"exports": { ".": "./src/index.ts" }` and no build step. Vite and Vitest compile TS directly;
  Node scripts run through `tsx` (added in Phase 1). Type checking is `tsc --noEmit` per package.
- **TypeScript 6.0** (pinned `~6.0`), not 7.x: `typescript-eslint` supports only TypeScript
  below 6.1 so far. Upgrade when it supports TS 7.
- **Strict compiler options** in `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `verbatimModuleSyntax`. Node packages use `NodeNext`
  resolution (relative imports end in `.js`); the web app uses `Bundler`.
- **ESLint 10 flat config** with type-aware `typescript-eslint`; **Prettier** runs on its own
  (no `eslint-plugin-prettier`).
- **`CardSeenEvent`** is defined twice on purpose: a TS type with an `isCardSeenEvent` guard, and
  a JSON Schema for agents in other languages (the C# MTGO agent). Tests check that both accept
  and reject the same samples. `@scout/core` has no runtime dependencies; `ajv` is a dev
  dependency used only in tests.
- **pnpm** is pinned through `packageManager` in the root `package.json`. CI uses
  `pnpm/action-setup`, which reads that field.

## Consequences

- No `dist/` folders and nothing to rebuild while working on several packages at once.
- `@scout/core` cannot be imported by plain `node` without a TS loader. If a package ever needs
  publishing to npm, add a build (e.g. `tsc` or `tsdown`) for that package only.
- Line endings are forced to LF (`.gitattributes`) so Prettier checks pass on both Windows and CI.
