# Releases (release-please)

Read before writing a pull request title or touching versions, changelogs or `release-please-config.json`. The full flow: [Releases and versions](../../../apps/docs/docs/release.md).

- The pull request title becomes the squash commit on `main` and the changelog line; only the types `feat`, `fix`, `perf`, `revert` and `docs` reach a changelog. The GitHub Release lists them as one flat list.
- One version for the whole repository: a release raises the `package.json` of every app and package (the `extra-files` globs of `release-please-config.json`), tags `vX.Y.Z` and publishes every npm package and the api image. A new app or package starts at the repository's current version.
- A release needs one of those types anywhere in the repository since the last release; without one release-please skips it, also with `release-as` set in `release-please-config.json`.
- The old `<component>-vX.Y.Z` tags and the per-folder `CHANGELOG.md` files are history: nothing reads or writes them any more.
- No breaking marker (`!`, `BREAKING CHANGE:`) before 1.0.0.
- Never edit `.release-please-manifest.json`, `CHANGELOG.md` or the `version` in a `package.json`: release-please writes them in the release pull request.
- Leave the release pull request alone: the maintainer merges it by hand, no workflow merges it, and releases, tags and publishes are the owner's.
