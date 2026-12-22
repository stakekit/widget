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
for the first release of the element: `0.0.302` was the last `0.0.x`
(`SKApp`, `renderSKWidget`). Remove `release-as` once `1.0.0` is released;
until then every release pull request proposes `1.0.0`.

## Publishing authority

Stable npm publication uses the `production` GitHub environment, which must
require approval from a release maintainer.

Trusted publishing is bound to `.github/workflows/release.yml`.

## Stable releases

A push to `main` runs Release Please. Release Please maintains the release pull
request and creates the package Git tag and GitHub release when that pull
request is merged.

The `production` environment approval gates the release job.

The workflow publishes only when all of these conditions hold:

1. A GitHub release exists for `@stakekit/widget@<version>`.
2. That exact package version is not already present on npm.
3. The tagged source builds successfully.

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

Document breaking changes and actions hosts must take in
[the migration guide](../packages/widget/MIGRATION.md), grouped by version.
Give the old behavior, its replacement and what the host needs to change.
The guide ships inside the npm package: use fragment links within it and
absolute public repository links for anything outside it.
