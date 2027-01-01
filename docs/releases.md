# Releases

`@stakekit/widget` (`packages/widget`, the `<yield-widget>` element)
publishes to npm from `main` through Release Please. Those releases use the
npm `latest` tag.

## Versions

Release Please bumps the version by semver from the Conventional Commits
merged since the last release: `fix` a patch, `feat` a minor, and a commit
marked breaking (`!` or a `BREAKING CHANGE:` footer) a major. Hidden types
(`refactor`, `test`, `build`, `chore`, `ci`, `docs`) release nothing on their
own.

The package config in `release-please-config.json` sets `release-as: 1.0.0`
for the first release of the element: every `0.0.x` release is the React
component (`SKApp`, `renderSKWidget`). Remove `release-as` once the `1.0.0` tag exists,
even if publishing it to npm failed; until then every release pull request
proposes `1.0.0`.

## Publishing authority

The `publish` job runs in the `production` GitHub environment, and trusted
publishing is bound to `.github/workflows/release.yml`.

Approval is a repository setting that the workflow cannot enforce. A
repository administrator must add the release maintainers under
**Settings → Environments → production → Required reviewers**. Until then a
release publishes as soon as its checks pass.

## Stable releases

A push to `main` runs Release Please. Release Please maintains the release pull
request and creates the package Git tag and GitHub release when that pull
request is merged.

The workflow publishes only when all of these conditions hold:

1. A GitHub release exists for `@stakekit/widget@<version>`.
2. That exact package version is not already present on npm.
3. Every CI job passes on the tagged commit. The release workflow runs
   `ci.yml` on it, since CI does not run on the release pull request.
4. A reviewer approves, once the environment requires it.
5. The tagged source builds successfully.

If a check fails, the GitHub release stays without an npm version. Rerun the
failed jobs if the failure was transient (the next push to `main` also tries
again); otherwise merge the fix and release a new version. If `1.0.0` itself
failed, remove `release-as` first: its tag already exists, so the next version
is `1.0.1` or later. Until a new version is released, every push to `main`
checks the failed tag again.

Stable releases publish without an alternate dist-tag and therefore update
`latest`.

## Release notes

Release Please writes `packages/widget/CHANGELOG.md` from Conventional Commits.
Describe the user-visible change in the commit subject. Leave the generated
changelog alone; routine fixes and visual changes need no README entry.

When the integration contract changes, update the affected guide in the same
change:

- [README](../README.md) for installation, quick start and browser support.
- [Configuration](configuration.md) for properties, events, methods, slots,
  styling and framework setup.
- [External providers](external-providers.md) for host wallet behavior.

[The migration guide](../packages/widget/MIGRATION.md) covers only what a host
must change to move to a new major version, such as from `SKApp` to
`<yield-widget>`. Give the old API, its replacement and what to change. Leave
out what hosts don't act on, such as new types, fixes, tracking corrections and
copy changes, and anything only our own hosts use. The guide ships inside the
npm package: use fragment links within it and absolute public repository links
for anything outside it.
