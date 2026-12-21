# Stage 001: WXT MV3 scaffold, strict TS, lint/format, and CI permission gate

- Campaign: [002](../002-plan.md)
- Status: push-ready
- Depends on: none
- Line budget: 550 lines

## Description

Initialize the strict TypeScript + WXT (vanilla template) MV3 workspace with committed `package-lock.json`, ESLint, Prettier, Vitest, a CI manifest-permission verifier, `docs/architecture.md`, and `CHANGELOG.md`.

## Entry state

- Git is initialized (`main` branch, `.gitignore`, initial repository commit), Campaign `002` is `ready`, and no `package.json`, `wxt.config.ts`, or `tsconfig.json` exists yet.

## Exit state

- WXT builds and zips a valid MV3 Chrome extension with only `activeTab` and `scripting` permissions, `Alt+Shift+P` command, and no `default_popup`.
- `tsc --noEmit`, ESLint, Prettier, Vitest, and the manifest-permission check pass locally and in `.github/workflows/ci.yml`.
- `docs/architecture.md` and `CHANGELOG.md` document M1 boundaries and permissions.

## Scope and exclusions

- **In scope:** workspace config, `wxt.config.ts`, minimal scaffold-only `entrypoints/background.ts` (bare minimum for WXT manifest emission, no unnecessary listeners; `003` owns actual background behavior), lint/format/test tooling, `scripts/check-manifest-permissions.mjs`, `.github/workflows/ci.yml` (hosted CI requires GitHub remote; local dev does not), `docs/architecture.md`, and `CHANGELOG.md`.
- **Exclusions:** capture state machine/message contracts (Stage 002), stitch geometry (Stage 003), and runtime capture/preview code (Campaigns 003–004).

## Target files and modules

- `package.json`
- `package-lock.json`
- `tsconfig.json`
- `wxt.config.ts`
- `entrypoints/background.ts` (minimal scaffold only)
- `eslint.config.*`
- `.prettierrc`
- `vitest.config.ts`
- `scripts/check-manifest-permissions.mjs`
- `.github/workflows/ci.yml`
- `docs/architecture.md`
- `CHANGELOG.md`

## Contracts preserved

- Strict TypeScript, Node.js LTS with committed lockfile, local bundled assets only, and minimal M1 MV3 permissions (`activeTab`, `scripting`, no `default_popup`).

## Validation

- Run `env-preflight` first (`node --version`, `npm --version` — record actual observed versions and verify supported Node.js LTS + WXT compatibility before pinning in CI, never invent versions).
- Run `npm ci` / `npm test`, `npx tsc --noEmit`, ESLint, Prettier check, WXT build/zip, and `node scripts/check-manifest-permissions.mjs` confirming `activeTab`, `scripting`, `Alt+Shift+P`, and absence of `default_popup`.

## Evidence

- Part 001 (2026-12-21): `env-preflight` recorded Node `v24.22.3`, npm `10.9.4`, Git `2.56.0.windows.2`, Windows 11 Home `10.0.26300`. `npx tsc --noEmit`, ESLint, Prettier check, `npx vitest run` (no tests; `passWithNoTests`), and `npx wxt build` all pass. Built `.output/chrome-mv3/manifest.json` declares permissions `["activeTab","scripting"]`, `action.default_title` only (no `default_popup`), command `capture-page` (`Alt+Shift+P`), and service worker `background.js`. Loading `.output/chrome-mv3` in Chromium `159.0.8154.6` starts the service worker and opens no extra extension pages. Stage 001 Parts 002–003 pending.
- Part 002 (2026-12-21): Added `scripts/check-manifest-permissions.mjs` and `.github/workflows/ci.yml` (Node `24`, `npm ci`, license check, typecheck, lint, format check, Vitest, WXT build/zip, manifest permission check). Verified `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run zip`, `node scripts/check-manifest-permissions.mjs`, and `AGPL-3.0-only` license check all pass.
- Part 003 (2026-12-21): Added `docs/architecture.md` and `CHANGELOG.md` documenting M1 module boundaries, `activeTab` + `scripting` + `Alt+Shift+P` permission baseline, privacy rules, and `AGPL-3.0-only` licensing. Verified Stage 001 full check suite passes.

## Risks and rollback

- **Risk:** WXT or ESLint peer-dependency mismatch on local Node LTS; mitigate by checking tool versions in `env-preflight` and pinning compatible versions in `package-lock.json`.
- **Rollback:** Revert the stage commit; no runtime extension features exist yet.

## Parts

Parts register: [002-0001-parts.md](002-0001-parts.md)

- [x] 001: Initialize WXT vanilla MV3 workspace, strict TypeScript, ESLint, Prettier, and Vitest (~220 lines)
- [x] 002: Add manifest permission verifier script and GitHub Actions CI workflow (~180 lines)
- [x] 003: Create initial docs/architecture.md and CHANGELOG.md documenting M1 boundaries and permissions (~150 lines)
