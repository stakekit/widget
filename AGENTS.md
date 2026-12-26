# Yield Widget: Agent Guide

`packages/widget` publishes `@stakekit/widget`, the `<yield-widget>` custom
element built with Effect UI, TypeScript, StyleX and Vite. It renders in a
shadow root. `packages/examples` contains hosts, not widget code.

## Read for the task

- **Module ownership or imports:** `packages/widget/scripts/architecture/module-map.ts`
  and ADRs 0007 and 0013. Treat a failing architecture check as design feedback.
- **UI:** `docs/design-system.md`. Register each new part's `*.cases.ts` in
  `src/ui/cases.ts`. Update English and French copy together.
- **Wallet internals:** `docs/wallet.md`. For host wallets see `docs/external-providers.md`.
- **Host contract:** `packages/widget/src/public-api/`, `docs/configuration.md`
  and ADR 0016. For integration changes follow the
  [release notes policy](docs/releases.md#release-notes).
- **Effect or Effect UI:** run `git submodule update --init .repos/effect`,
  then read `.repos/effect/LLMS.md` and the relevant upstream source or tests.
  The submodule matches the catalog version. Use `.repos/` only for reference.
- **Backend:** locate the source with `mise exec -- printenv YIELD_BACKEND_DIR`
  (`mise.local.toml`) or use the OpenAPI specs fetched by `gen:api`.
- **Terminology or decisions:** `GLOSSARY.md`, `docs/agents/domain.md` and
  the relevant current decisions in `docs/adr/`.
- **Local specs, issues or triage:** `docs/agents/issue-tracker.md` and
  `docs/agents/triage-labels.md`. For publishing see `docs/releases.md`.

## Working rules

- Keep TypeScript files in a package tsconfig so lint includes type checks.
  Avoid nested ternaries and mutable bindings used to select values. Give
  any necessary suppression a narrow scope and a reason.
- React runs only in the Vite and Next.js examples and React dialog test hosts
  (`tests/journeys/support/react-hosts`, using `createElement`). React types
  outside those hosts belong only in `/react` declarations and packed consumers.
- A `chain-registry` bump requires `gen:cosmos-chains`; review dropped chains.
  Regenerate `YieldProviderId` with `gen:yield-providers` and `--source <file>`
  or `YIELD_PROVIDERS_ENUM_PATH`. Commit generated changes.
- Lower the test duplication limit when duplication drops; never raise it to
  pass. Raise a bundle budget only alongside an intended increase. Prefer a
  narrow dependency fix to an audit exception; explain exceptions in `audit.ignore`.

## Commands and verification

Run from the root. `mise tasks` lists workspace tasks; use
`mise exec -- pnpm --filter @stakekit/widget <script>` for package scripts.
Install dependencies only as needed, using the normal pnpm store. See
[Development](README.md#development) for the real-API playground; mocks are
for tests only.

- Choose the smallest relevant tests. Node tests share workers. Use
  `*.isolated.test.ts` for module mocks or MSW-patched `fetch`: Effect's
  `FetchHttpClient` keeps the first `fetch` it sees.
- Use `*.browser.test.ts` for browser tests and `tests/journeys/` for host
  flows. Mock requests per page. Set media through `emulateMedia`, not CDP.
  `mise run test:dist` and `mise run test:smoke` build the widget first.
- Before handoff run `mise run lint:widget`. Run `mise run check-hygiene`
  for module, dependency, duplication or translation changes. Use
  `mise run check` for broad or risky work and `mise run lint:format` for docs.
- Cached tasks use the input groups in `mise.toml`; include new input paths
  there. `mise run --force <task>` reruns a task; `--task-cache off` bypasses
  stored results. Performance budgets and sign-offs live in
  `packages/widget/scripts/perf/report.ts` and `packages/widget/PERF.md`.
