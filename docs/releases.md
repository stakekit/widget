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

Release Please writes `packages/widget/CHANGELOG.md` from the Conventional
Commit subjects merged to `main`; do not edit it by hand. A change hosts must
act on or will notice (a deprecation, a precedence change, a visual change, a
removed property, event or slot) also documents it in the README's
[Upgrading](../README.md#upgrading) section, in the same change, with the
migration. Its commit subject names the change so the changelog entry points
hosts to that section. The move from `0.0.x` to `1.0` is documented in
`packages/widget/MIGRATION.md`, which ships in the package.
