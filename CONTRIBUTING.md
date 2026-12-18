# Contributing

Where questions, ideas, bugs and record requests go: [README](README.md#community-and-contributing).

## Setup

- Node 26 (`.nvmrc`) and pnpm 12 next to it (`npm install --global pnpm@12.25.1`, the version of `.github/pnpm/package.json`; the scripts in `tools/` look for pnpm in Node's folder, in `/usr/local/bin`, `/usr/bin` and `/bin`, next to the pnpm that runs them, then on the `PATH`), or the dev container in `.devcontainer/` (Node 26, Playwright Chromium, oasdiff, Schemathesis). The dev container runs with rootless podman only (`userns_mode: keep-id` in `.devcontainer/compose.yaml`, which Docker Engine does not accept).
- `pnpm install`, then `pnpm run build` (workspaces import each other's `dist/`).
- `pnpm install` also installs a pre-commit hook (`hooks/install.mjs`, shared by every git worktree). It runs Oxlint and Biome with the rules of `pnpm run lint` on the staged files and refuses the commit on a finding; `pnpm run format` applies the safe fixes. It runs no tests or type checks.
  - The hook runs the checkout's `node_modules/.bin/oxlint` and `node_modules/.bin/biome`. With `pnpm install` run in the dev container on a Linux host, the container need not be running. Where those binaries do not run on the host (another operating system, no `pnpm install` yet), the hook says so and the commit goes on unchecked: run `devcontainer exec --workspace-folder . pnpm run lint` before the pull request.
  - An own `core.hooksPath` or an existing `pre-commit` hook is left alone. The hook is not installed in CI.

## Before a pull request

- `pnpm run build`, `pnpm run typecheck`, `pnpm run lint`, `pnpm test`.
- Record changes: `pnpm run data:validate`.
- Token changes: made in RangeFoundry/brand; after its release, the `@rangefoundry/brand` entry of the `catalog` in `pnpm-workspace.yaml` moves to the new version from npm (the README of `packages/design-tokens`); `pnpm --filter @rangefoundry/design-tokens run generate` rewrites the generated files, which the tests compare; then `pnpm --filter @rangefoundry/design-tokens exec tsc -b tsconfig.build.json` and `pnpm exec api-extractor run --local` in that folder rewrite its API report from the new module.
- Interface changes (`packages/ui`): `pnpm --filter @rangefoundry/ui run storybook` shows the stories; `pnpm --filter @rangefoundry/ui run test:browser` runs them as tests with axe (it needs the Playwright browsers: `pnpm --filter @rangefoundry/ui exec playwright install chromium webkit`).
- A change to the exports of a package with an API report (`<name>.api.md` in its folder): `pnpm exec api-extractor run --local` in that folder rewrites the report, which the build compares and the pull request shows. A declaration that names a type the package does not export fails the run (`ae-forgotten-export`): export the type or write it out.
- API changes, in the dev container (the checks need oasdiff and Schemathesis): `pnpm run api:check` (a breaking change also rewrites the baseline: `pnpm --filter @rangefoundry/tools run api-baseline`) and `pnpm run api:conformance` against a running API.
- CI (`.github/workflows/ci.yml`) also runs `pnpm run docs:check`, `pnpm audit` (`tools/src/audit.ts`: high and critical advisories, except the allowlisted ones without a fix), the license policy (`tools/src/licences.ts`: licenses of the production dependencies of the API image and the web app, and the list of them in `NOTICE`), the API contract checks, the e2e tests, the drawing baseline, the workflow lint (actionlint, zizmor) and the dependency review.

## Rules

- A record carries its source (provenance) wherever it has one, and the terms where the source states them; values taken as facts carry a page citation. The schema takes a record without provenance; `data:validate` (the publishing gate, `packages/catalog/src/records.ts`) asks a bullet or powder for a source only for its detailed fields, a manufacturer for none, a primer, case, capacity, caliber class or rulebook record for one per data field, and refuses a cartridge, load, published-load file, target face, firing, range or chrono record without one ("needs provenance"). It also runs the maker-source rule (`packages/catalog/src/maker-rows.ts`): a bullet or powder may cite a maker's published source, with its fields named, a terms URL and no license, only for the `country`, the bullet geometry and the powder `aliases`, `bulkDensity`, composition, kernel (`perforation`, `grainDimensions`), `heatOfExplosion` and `transport`, and a powder a maker's `fitted` source that names only `interior` (a source of origin `community` that names only the bullet `length` needs no terms URL; a maker's document without a URL is cited by its `title` and `publisher`), and a load or published-load file cites no maker source; every source outside the listed non-maker ids counts as a maker's, and a listed one may name only the bullet and powder fields listed for it in `nonMakerSources` and stands in a load or published-load file only where its entry allows it.
- Results are simulations, not load data: no wording that calls a load or a result safe.
- Names of the record fields, the user data files and the API bodies, with the terms to avoid: [GLOSSARY.md](GLOSSARY.md).
- A pull request that adds a major user-visible feature adds a news item (`apps/web/news/YYYY-MM-DD-slug.md`: front matter `title` and `link`, two sentences) for the home page's What's new list, reviewed like any file; smaller changes are in the changelogs only.
- Every spike and model-change issue ends with an entry in the [research log](apps/docs/docs/research/index.md) (negative or null results too), from the template on that page, and is closed with a link to it. `pnpm --filter @rangefoundry/docs test` fails on an entry that misses a section.

## Data requests, translations and review

- A missing record or wrong data: open an issue with the [data or record request](.github/ISSUE_TEMPLATE/data.yml) form, or with Report an issue in the web app ([report form](.github/ISSUE_TEMPLATE/user-report.yml), type Wrong data). Bugs and features have their own forms ([bug](.github/ISSUE_TEMPLATE/bug.yml), [feature](.github/ISSUE_TEMPLATE/feature.yml)).
- A component record (cartridge, bullet, powder, case, primer) needs a source: name the document or URL.
- Translations: the interface texts, the catalogue files and how to add a language are in [Translating the interface](apps/docs/docs/translating.md).
- Review: every pull request is read by a second reader, a person or a review agent, and enters `main` only with the required checks green: `check`, which waits for every CI job, and `e2e` ([CI tools](apps/docs/docs/ci-tools.md)). A finding that is not fixed in the pull request becomes an issue.

## Commits and pull requests

- Commit messages and pull request titles follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/): `<type>(<scope>): <summary>`.
  - Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`, `style`.
  - Scope (optional): the workspace or area, for example `ballistics`, `api`, `web`, `catalog`, `schema`, `svg-drawings`, `importers`, `tools`, `e2e`.
  - Breaking change: no marker before 1.0.0. From 1.0.0 on, `!` after the type or scope, or a `BREAKING CHANGE:` footer.
- Commits are signed (SSH or GPG key).
- Branches: `main` is the only long-lived branch. Branch from it as `<type>/<issue>-<slug>` (for example `fix/123-powder-search`) and open the pull request against `main`.
- Pull requests are squash-merged into `main`. The title becomes the commit on `main` and the changelog line; the `PR title` check enforces its format, and so does `check`. CI does not run when a title is edited: after fixing a title, re-run the failed jobs of its CI run.
- The pull request body says what changed and why, names the checks run, and references the issue (`Closes #123`).
- A contribution is licensed under the license of the files it changes ([License](README.md#license)). There is no contributor license agreement (CLA).

## Releases

- release-please keeps one release pull request open; the maintainer merges it by hand, and only that merge releases ([Releases and versions](apps/docs/docs/release.md)).
