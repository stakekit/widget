# Releases

`@stakekit/widget` (`packages/widget`, the `<yield-widget>` element) and its
framework wrappers, `@stakekit/widget-react`, `@stakekit/widget-vue`,
`@stakekit/widget-svelte` and `@stakekit/widget-angular`
(`packages/widget-*`), publish to npm from `main` through Release Please.
Those releases use the npm `latest` tag.

## Versions

Release Please bumps the version by semver from the Conventional Commits
merged since the last release: `fix` a patch, `feat` a minor, and a commit
marked breaking (`!` or a `BREAKING CHANGE:` footer) a major. Hidden types
(`refactor`, `test`, `build`, `chore`, `ci`, `docs`) release nothing on their
own.

The five packages share one version (ADR 0016): the `linked-versions` plugin
in `release-please-config.json` gives every package the highest version any
of them gets, so a commit that releases only the element still releases each
wrapper at the same version, and all five share one release pull request.
Each wrapper's `@stakekit/widget` peer is `workspace:^`, which `pnpm publish`
turns into `^<the version released>`.

Each package config sets `release-as: 1.0.0` for the first release of the
element and the wrappers: `0.0.302` was the last `0.0.x` of the element
(`SKApp`, `renderSKWidget`), and the wrappers start at `1.0.0`. Remove
`release-as` from every package once `1.0.0` is released; until then every
release pull request proposes `1.0.0`.

## Publishing authority

Stable npm publication uses the `production` GitHub environment, which must
require approval from a release maintainer.

Trusted publishing is bound to `.github/workflows/release.yml`, per package.
npm configures a trusted publisher only for a package that exists, so before
the first release a maintainer creates each wrapper on npm (`npm stage publish
--access public` of a placeholder manifest with its name, then rejects the
staged version) and adds this workflow as its trusted publisher with direct
publishing allowed. npm expires a trusted publisher no workflow run validates
within 48 hours, so merge the release pull request within that window.

## Stable releases

A push to `main` runs Release Please. Release Please maintains the release pull
request and creates each package's Git tag and GitHub release when that pull
request is merged.

The `production` environment approval gates the release job.

The workflow publishes a package only when all of these conditions hold:

1. A GitHub release exists for `<package>@<version>`.
2. That exact package version is not already present on npm.
3. The tagged source builds successfully (`mise run build`: the element, then
   each wrapper against its `dist`).

It publishes the element first, then the wrappers; `@stakekit/widget-angular`
publishes its `dist` (`publishConfig.directory`), the Angular package format.
A rerun publishes only the packages still missing from npm.

Stable releases publish without an alternate dist-tag and therefore update
`latest`.

## Release notes

Release Please writes each package's `CHANGELOG.md` (`packages/widget/`,
`packages/widget-*/`) from the Conventional Commit subjects merged to `main`
that touch it; do not edit them by hand. A change hosts must
act on or will notice (a deprecation, a precedence change, a visual change, a
removed property, event or slot) also documents it in the README's
[Upgrading](../README.md#upgrading) section, in the same change, with the
migration. Its commit subject names the change so the changelog entry points
hosts to that section. The move from `0.0.x` to `1.0` is documented in
`packages/widget/MIGRATION.md`, which ships in the package.
