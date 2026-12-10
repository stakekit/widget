# Yield Widget: Agent Guide

This is a pnpm-workspace monorepo with root tasks in `mise.toml`. The main
package is `@stakekit/widget` in `packages/widget`: the `<yield-widget>`
custom element, rendered with Effect UI into its own shadow root and styled
with StyleX (TypeScript and Vite, no React). It publishes a side-effect-free
root entry, the self-defining `/define` entry, and `dist/yield-widget.js` for
CDN hosts. `packages/examples` holds the example hosts.

This file is operational guidance. The code and executable checks are the
source of truth for behavior.

## Read before changing code

| Work                                                             | Read                                                                                                                                                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ownership, dependency direction, and Module interfaces           | `packages/widget/scripts/architecture/module-map.ts` (the layers and what each may import), ADRs 0007 and 0013                                                                             |
| Project vocabulary                                               | `GLOSSARY.md`                                                                                                                                                                              |
| UI: screens, components, styling, theming, and the Design System | `docs/design-system.md`                                                                                                                                                                    |
| The host contract (properties, events, methods, slots)           | `packages/widget/src/public-api/`, `packages/widget/MIGRATION.md`, ADR 0016                                                                                                                |
| A decision that constrains the change                            | The relevant current file in `docs/adr/`                                                                                                                                                   |
| Effect and Effect UI APIs                                        | Run `git submodule update --init .repos/effect` (pinned to the same release as the catalog `effect` version), then read `.repos/effect/LLMS.md`, then the exact upstream source or tests   |
| Wallets                                                          | `docs/wallet.md`                                                                                                                                                                           |
| Local issues, domain docs, and triage                            | `docs/agents/`                                                                                                                                                                             |
| Backend API behavior                                             | The backend source, if available: resolve its path with `mise exec -- printenv YIELD_BACKEND_DIR` (set in the gitignored `mise.local.toml`). Otherwise the OpenAPI specs `gen:api` fetches |
| Publishing                                                       | `docs/releases.md`                                                                                                                                                                         |

## Commands

Run pnpm through the version pinned by mise: `mise exec -- pnpm ...`. Root
`pnpm <script>` commands alias the `mise run <task>` tasks in `mise.toml`.

- `pnpm dev` — the playground (`packages/widget/playground`, port 5174):
  `<yield-widget>` configured live from its panel and the page link, with the
  scripted host wallet on `window.skDev`, the `footer` and `chain-picker` slot
  samples, the host methods and a log of every `yield-*` event. Effect UI's
  DevTools attach on the dev server; `?devtools` mounts the root with
  `BrowserHost.mount` in a shadow root instead of the element, and
  `?gallery` lists the Design System Cases. API mocking belongs to tests only.
  `build:website` builds it into `dist/website` against the package build
  (part of `build`), with the Ledger Live manifests under `ledger-manifest/`.
- `pnpm --filter @stakekit/widget lint` — one pass of oxlint and type checking
  on the Effect-patched tsrs (`effect-tsgo --tsrs-lint oxlint --type-check`):
  the type-aware rules, StyleX's rules on `src/ui`, the widget's rule plugins in
  `scripts/oxlint/`, and every TypeScript and Effect diagnostic of
  `tsconfig.json`, oxlint-ignored files included. `lint:fix` applies oxlint's
  fixes. Keep every TypeScript file in a package tsconfig: a file outside one is
  linted but not type-checked.
- `pnpm format` — formats the repository with oxfmt (`.oxfmtrc.json`), imports
  sorted; `pnpm lint:format` checks it.
- `pnpm --filter @stakekit/widget test:unit` — Node tests: the `unit` project
  and, for `*.isolated.test.*` files, `unit-isolated`.
- `pnpm --filter @stakekit/widget test:browser` — Chromium tests; the
  element's and the popups' tests also run in WebKit.
- `pnpm --filter @stakekit/widget test:dist` — `*.dist.browser.test.ts` in
  Chromium and WebKit against the package build (`dist`): the CDN file and the
  split StyleX CSS. Build first.
- `pnpm --filter @stakekit/widget test:journeys` — the journeys
  (`tests/journeys`): the Widget mounted as a host mounts it, through
  `mountWidget` (`tests/journeys/support/mount-widget.ts`), against the
  widget's MSW fixtures.
- `pnpm --filter @stakekit/widget-react test` — the React wrapper
  (`packages/widget-react`) against the built element, on React 19 and, through
  the `react-18` fixture package, React 18: Chromium tests and server
  rendering in Node. Build the widget first (`mise run test:widget-react` does).
- `pnpm check-hygiene` — dependency-cruiser, Knip, jscpd duplication of
  source and of tests, and the translation files (English and French hold the
  same keys and placeholders; no key goes unread); run after changing the
  import graph, copying code between Modules, or editing copy. The tests'
  limit (`packages/widget/.jscpd-tests.json`) is a ratchet: lower it when
  duplication drops, never raise it to pass.
- `pnpm --filter @stakekit/widget gen:cosmos-chains` — regenerates the Cosmos
  wallet chains and Keplr chain descriptions in `src/generated/` from the
  pinned `chain-registry`. Run it after bumping `chain-registry`, review the
  diff (a bump can drop chains the registry marks killed), and commit it; a
  unit test fails while the files are stale.
- `pnpm --filter @stakekit/widget gen:yield-providers` — regenerates the
  public `YieldProviderId` constants from the backend's yield provider enum,
  read from `YIELD_PROVIDERS_ENUM_PATH` (set in `mise.local.toml`) or
  `--source <enum file>`. Commit the regenerated file.
- `pnpm lint` — formatting, the widget's oxlint and type checks, and the
  workflow checks (`lint:workflows`: actionlint with shellcheck, and zizmor's
  offline audits configured in `.github/zizmor.yml`).
- `pnpm build` — the package build (`build:widget`): `dist`, its declarations
  and checks, and the playground website.
- `pnpm check` — lint, hygiene, tests, and builds.
- `mise run audit` — `pnpm audit` over the lockfile; CI fails on any advisory
  not accepted in `auditConfig.ignoreGhsas` in `pnpm-workspace.yaml`. Fix an
  advisory with a narrow override or a lockfile update before accepting it, and
  accept one only with its reason, as a comment beside it.
- `pnpm --filter @stakekit/widget check:package-types` — installs the packed
  package (`pnpm pack`, so `files` and `exports` apply) into an isolated
  consumer and type-checks `tests/package-types` against it; part of `build`.
- `pnpm --filter @stakekit/widget check:host-bundlers` — checks that esbuild
  hosts such as Angular can resolve the built `dist`; part of `build`.
- `pnpm --filter @stakekit/widget check:stylex-css` — fails when the built
  entries hold no StyleX rules; part of `build`.
- `pnpm --filter @stakekit/widget check:bundle-size` — fails when the gzip size
  of `/define` plus every chunk it imports statically exceeds its budget in
  `scripts/bundle-size/check-entry-size.ts`; part of `build`. Raise a budget
  only for an intended increase, in the same change.
- `pnpm test:smoke` — builds the example hosts in `packages/examples` against
  the built `dist` (they depend on the workspace package) and loads them in
  Chromium with the API mocked by the widget's MSW fixtures, failing on console
  errors, a missing frame, or a broken property, event, slot or method
  binding. Part of `test`.
- `mise run perf:compare -- --label "<run>"` — builds the package and times
  the widget in Chromium with 4× CPU throttling (Earn ready, amount typing,
  the 500-token picker, mount/remove cycles, stake flows' heap), checking the
  spec §8 gates against absolute budgets (`scripts/perf/report.ts`, set
  on an Apple M1 Max) and writing the run to `packages/widget/PERF.md`.
  `-- --measure <group>` (`earnReady`, `typing`, `picker`, `stakeFlows`,
  `mountRemove`; repeatable) runs and records only those groups,
  `--runs`/`--passes` lower the precision and `--dry-run` only logs the
  samples. Not part of `check` or CI (no fixed self-hosted runner).

mise caches `lint:widget`, `lint:workflows`, `check-hygiene`, `test:unit`,
`test:browser`, `test:dist`, `test:journeys`, `test:smoke` and
`build:widget` (`tools/mise/cached-tasks.toml`), so `pnpm lint`, `pnpm test`,
and `pnpm check` skip work whose inputs (the widget or example files, env
files, lockfile, and root configs) are unchanged, and restore results stored
on any branch or worktree. `build:widget` reads no tests but the packed-types
consumers, so editing a test leaves the build cached. `mise run --force
<task>` reruns one; `--task-cache off` ignores stored results. A new input,
such as a widget file outside the listed directories, belongs in the input
groups in `mise.toml`.

Install dependencies only when manifests, the lockfile, or the task require it.
Use the normal pnpm store rather than creating a project-local store.

Test project selection is filename-based: `*.browser.test.ts` uses Chromium,
`*.dist.browser.test.ts` runs against `dist`, files under `tests/journeys`
run as journeys, `*.isolated.test.ts` runs in Node in a fresh worker per
file, and other tests run in Node in shared workers, so a module the files
have in common loads once per worker. A shared worker keeps module state
between files: a module mock (`vi.mock`, `vi.doMock`) belongs in an
`*.isolated.test.*` file (`widget/no-module-mock-in-shared-test`), and so does
a Node test that relies on MSW patching `fetch`, since Effect's
`FetchHttpClient` keeps the first `fetch` it sees. Chromium test files run
two at a time, each mocking the API in its own page through MSW's `fetch` and
`XMLHttpRequest` interceptors (`tests/mocks/network.ts`, no service worker);
Chromium resolves no host but the Vitest server, so images, fonts and scripts
never reach the real network. Set emulated media through the `emulateMedia`
browser command (`tests/support/emulated-media.ts`), never through `cdp()`.

## Working rules

- Treat architecture-check failures as design feedback. Do not add blanket or
  unused suppressions.
- Every new Design System part gets a `*.cases.ts` registered in
  `src/ui/cases.ts`; the Case test and the playground's gallery read them.
- Avoid nested ternaries and mutable bindings used to select values.
- Update English and French translation files together for user-facing copy.
- A change hosts must act on or will notice goes into the README's Upgrading
  section in the same change (`docs/releases.md`).
- Treat `.repos/` as read-only reference material and never import from it.
  React appears only in the React wrapper (`packages/widget-react`), the
  example hosts (`packages/examples/with-vite`, `with-nextjs`) and the widget's
  test host pages (`tests/journeys/support/react-hosts`) that place the widget
  inside React dialog libraries; those pages use `createElement`, so the
  widget compiles no JSX, and the React lint rules apply only to them, the
  wrapper and the example hosts.

## Documentation

- Before changing domain vocabulary or ADRs, follow `docs/agents/domain.md`.
- Before creating or updating local specifications, issues, or triage state,
  follow `docs/agents/issue-tracker.md` and `docs/agents/triage-labels.md`.

## Before finishing

Run the smallest relevant tests while working. Before handoff, run
`mise exec -- pnpm --filter @stakekit/widget lint`; also run
`mise exec -- pnpm check-hygiene` whenever modules moved, were added or deleted,
or their dependency edges changed. Scale up to `pnpm check` for broad or risky
changes.
