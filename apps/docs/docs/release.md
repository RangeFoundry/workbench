---

title: Releases and versions
sidebar_position: 2
---

# Releases and versions

## Versions

- Each released part has its own version, [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html), in its `package.json`, and its own tag `<component>-vX.Y.Z` and `CHANGELOG.md`: `packages/units` (`units`), `packages/statistics` (`statistics`), `packages/schema` (`schema`), `packages/svg-drawings` (`svg-drawings`), `packages/importers` (`importers`), `packages/catalog` (`catalog`), `packages/ballistics` (`ballistics`), `packages/catalog-files` (`catalog-files`), `packages/use-cases` (`use-cases`), `apps/api` (`api`), `apps/cli` (`cli`), `apps/web` (`web`) and `apps/docs` (`docs`), listed in `release-please-config.json`. `apps/e2e`, `tools`, `tooling/test-kit`, `packages/locale-format`, `packages/design-tokens`, `packages/ui`, `packages/shot-groups` and `packages/target-recognition` are not versioned. The first nine and `cli` are published to npmjs.com as `@rangefoundry/<name>`, each release as that version (step 5 below). `api` is published as a container image, `web` and `docs` are part of the Pages site below (`web` has a version, a tag and a changelog but no image). They are `private` workspaces, as are the workspaces that are not versioned.
- Apart from the dependency bumps below, a component gets a new version only when a `feat`, `fix`, `perf`, `revert` or `docs` commit since its last release touched its folder: release-please skips a component whose changelog section would be empty, so `build`, `ci`, `chore`, `refactor`, `test` and `style` commits alone release nothing. A change only in `packages/locale-format`, `packages/design-tokens`, `packages/ui`, `packages/shot-groups` or `packages/target-recognition` releases nothing until a listed component that depends on them releases (usually `web`), and it gets no changelog line of its own. The `node-workspace` plugin also raises the patch version of every listed workspace that depends on a changed one. Workspace dependencies are `workspace:*` ranges, which it leaves as they are, so `pnpm-lock.yaml` needs no change on the release branch; `pnpm pack` writes the released version into each tarball.
- The plugin counts dev dependencies as release edges too, also those only tests read (CI selects a test by them): a `catalog` release also releases `svg-drawings`, and a `web` or `cli` release also releases `docs`, each with a changelog note that names only the dependency.
- A `"release-as"` on an entry of `packages` in `release-please-config.json` sets the next version of that component (it does not make a component release: that still takes a commit as above). It is removed right after its release pull request is merged, or release-please proposes that version again. `.release-please-manifest.json` holds the last released version of each component.
- From 1.0.0 on, `fix` raises the patch version, `feat` the minor version, and a breaking change (`!` or a `BREAKING CHANGE:` footer) the major version. Until 1.0.0, commits carry no breaking marker.
- The HTTP API has one version: the version of `@rangefoundry/api`. The API document carries it as `info.version` (`apps/api/src/version.ts`), and the REST API page of this site shows it. Every public route is under `/v1`.

## Flow

1. Work lands on `main` by squash-merged pull requests with a Conventional Commits title (CONTRIBUTING.md); that title is the changelog line.
2. On every push to `main`, `release.yml` runs release-please: it opens or updates one release pull request with the next version of each changed component, its `CHANGELOG.md` section and the version in its `package.json`. Only `feat`, `fix`, `perf`, `revert` and `docs` commits appear in the changelogs.
3. Every `main` merge is releasable, but only merging the release pull request releases. The maintainer merges it by hand, when its required checks pass. No workflow merges it. A push to `main` that is not that merge tags and publishes nothing. Merging it tags each released component `<component>-vX.Y.Z` and publishes its GitHub Release with that changelog section, marked as a pre-release while the version is below 1.0.0. The images and libraries below are built in the run of that merge.
4. When `api` is released, the same workflow builds `ghcr.io/rangefoundry/workbench-api` from that tag, then:
   - scans it with Grype (a fixable critical finding stops the publish)
   - pushes the tags `X.Y.Z`, `X.Y` and `sha-<commit>` (the version of that component)
   - attests its build provenance (`gh attestation verify oci://ghcr.io/rangefoundry/workbench-api:X.Y.Z -R RangeFoundry/workbench`)
   - generates an SPDX SBOM of the image with Syft (a pinned container image, run on the saved image before the registry login), attests it for the pushed digest (`gh attestation verify oci://ghcr.io/rangefoundry/workbench-api:X.Y.Z -R RangeFoundry/workbench --predicate-type https://spdx.dev/Document/v2.3`), and the `sbom-release` job attaches it to the component's GitHub Release as `workbench-api-X.Y.Z.spdx.json` (a job apart from the image build, so no step that runs image code holds `contents: write`)
5. When one of the npm packages is released, the `pack-check` job builds the packages from the release commit and runs `pnpm run pack:check`. The `publish` job then calls the shared workflow [`publish-npm.yml`](https://github.com/LandinHaus/workflows/blob/v0.2.0/.github/workflows/publish-npm.yml), pinned by commit SHA, with a release tag of the run: it checks out the tag, installs and builds with install and publish scripts off, and runs `pnpm publish -r`, which publishes in dependency order every public package whose version is not on npm yet (`pnpm pack` writes the version of each `workspace:` dependency into the tarball). It takes pnpm from `packageManager` in the root `package.json` and uses npm trusted publishing (OIDC, `id-token: write`), so the repository holds no npm token, and npm records a provenance statement with each version. The job that holds the OIDC token runs the repository's build. A failed publish is repeated with "Re-run failed jobs".

The release pull request is opened with the token of the organization's release GitHub App (`RELEASE_APP_CLIENT_ID`, `RELEASE_APP_PRIVATE_KEY`, [repository settings](ci-tools.md)). GitHub signs the App's API commits (`main` requires signed commits), and a pull request of the App starts its required checks without anyone approving them. Without the App (the variable is unset or the App is not installed on the repository) release-please falls back to the workflow token: the run says so in a warning, and the owner approves the pull request's workflow runs (Approve workflows to run on the pull request). It changes only versions and changelogs.

## Home page news

The web app's home page lists the newest five items of `apps/web/news/`, newest first. Each item is one file `YYYY-MM-DD-slug.md` (the date of the item, a slug of lowercase letters, digits and hyphens) with a front matter of `title` and `link` (an app path such as `/workbench` or a docs URL) and a text of two sentences below it. A file that breaks this format fails the web build. A pull request that adds a user-visible feature adds its item. Release notes stay in the changelogs of each component above.

## Pages site

`pages.yml` builds the site from `main` on every push to `main` and on `workflow_dispatch`, and deploys it at the site root.

`pnpm run pages:build` (`tools/src/pages.ts`, after `pnpm run build`) writes the site into `pages/`:

- the web app, a TanStack Start build under the base path, with every record page prerendered from the data files of the catalogue built from the data bundle, and its app shell as `404.html` (GitHub Pages answers every miss with it, and the app shows the path's page or Not found);
- the catalogue index and the records as data files under `api/`, the docs site under `docs/`, LICENSE, NOTICE, the data license (`data/LICENSE`) and `.nojekyll`.

The log prints the size of the client's scripts and styles.

Settings:

- `PAGES_BASE_PATH`: the path the site is served under, empty for a site root; unset, the project site's `/workbench`.
- `SITE_NEXT=true`: the build of `main` below `next/` of that path, `/workbench/next` by default. The offline layer's worker at the site root leaves the pages below `next/` to it.
- `PAGES_URL`: the site's origin, which sets the docs' `url`, the social image's address and the sitemap.
- `--sample`: only the cartridge, bullet and powder pages of `apps/web/src/lib/prerender-sample.ts` prerendered and no docs site, for the review and e2e loop. The data files stay complete.
- `--no-docs`: no docs site, every record prerendered (the e2e jobs' full build).

`pnpm run pages:serve` serves `pages/` under the same base path on `PORT` (default 3003), as GitHub Pages does:

```sh
E2E_RECORDS=tooling/test-kit/records pnpm run build   # the test fixtures the specs open join the bundle
pnpm run static:build
pnpm run pages:serve   # http://localhost:3003/workbench/
pnpm run test:e2e
pnpm --filter @rangefoundry/catalog run build   # the catalog without the fixtures again, before anything else
```

Pass `PAGES_URL` inline only: exported, it also turns on the e2e project `pages` against that site.

Upstream issues to recheck: TanStack/router#8741: drop the `/?root` entry when it closes (fix proposed in TanStack/router#8742; a distinct `spa.maskPath` is reported as another workaround in the issue thread). TanStack/router#8473: when it closes, retry the root `notFoundComponent` instead of the splat route (`apps/web/src/routes/$.tsx`), lift the exact pins of `@tanstack/react-start` and `@tanstack/react-router`, and rerun `apps/e2e/tests/hydration/hydration.spec.ts`.

## Self-hosting

- The web app is the static `pages/` folder that `pnpm run pages:build` writes (`PAGES_BASE_PATH` is the path the site is served under, empty for a site root, `/workbench` when unset). Any static host serves it: the calculations run in the browser, so there is no server process.
- The REST API is the container image `ghcr.io/rangefoundry/workbench-api`, one per `api` release (`docker run -p 127.0.0.1:3000:3000 ghcr.io/rangefoundry/workbench-api:X.Y.Z`). `compose.yaml` builds the same image from the repository, next to the docs site.

## npm packages

Published to npm, in dependency order: `units`, `statistics`, `schema`, `svg-drawings`, `importers`, `catalog`, `ballistics`, `catalog-files`, `use-cases` and `cli` (the `rangefoundry` command), each as `@rangefoundry/<name>`. The `publish` job of `release.yml` publishes the versions that are not on npm yet, with provenance. `pnpm run pack:check` fails when a published package depends on a workspace package that npm does not get.

Settings outside the repository, once per new package (see the [npm documentation on trusted publishers](https://docs.npmjs.com/trusted-publishers)).

1. npm attaches a trusted publisher only to a package that exists, so a new name gets a `0.0.0` placeholder first, staged with `npm stage publish` from the maintainer's account (staged publishing creates a package that does not exist: [npm stage](https://docs.npmjs.com/cli/v11/commands/npm-stage)). Every real version comes from the `publish` job.
2. On `https://www.npmjs.com/package/<name>/access`, Trusted publishing, GitHub Actions: organization `RangeFoundry`, repository `workbench`, workflow `release.yml`, environment `npm` (only `main` may deploy to it), allowed actions `npm publish`. A new trusted publisher expires unless its first publish succeeds within 2 days.
3. Publishing access: "Require two-factor authentication and disallow tokens".

`pnpm --filter @rangefoundry/<name> pack --dry-run` lists the package contents: `dist` without source maps and the license files (`catalog`: `LICENSE` for CC BY-SA 4.0 and `LICENSE-AGPL`), no sources, tests or records folder.

## Contract baselines

The stored and published contracts besides the API each have a committed baseline that a test compares with the build (`pnpm test`, the CI `test` groups `packages` and `web`):

- The JSON Schemas the schema build writes: `packages/schema/test/golden/json-schema/`.
- The export list (values and types) of each published package: `tools/test/golden/exports/<name>.txt`, one line per entry point and name.
- The user data file of the current format version (`user-data-v<version>.json`, replaced when the version changes; no older version is read): a file with a record of each kind, which the current code must read and write back unchanged, and which the next version refuses as a whole; share links of its records, one with text beyond ASCII (`share-link-v<version>.txt`, `share-link-text-v<version>.txt`): `apps/web/test/golden/`.

`pnpm run baselines` (after `pnpm run build`) rewrites the JSON Schemas, the export lists and the share links from the build. The user data file is edited by hand, so its diff shows the change of the format. Before 1.0.0 a pull request may rewrite a baseline in the same change. From 1.0.0 on, a rewrite is a breaking change and its pull request title carries the `!` marker.

## Validation results

The [results](models/validation.md#results) of the validation page are a local run on load rows that are not in the repository, updated by hand at each release. After the update, `pnpm run build`, then `VALIDATION_ROWS=<rows file> BALLISTICS_RECORDS=<records roots> pnpm --filter @rangefoundry/cli exec vitest run test/published-validation.test.ts` reruns `verify` on the validation split with the run's records and checks every velocity line of the page and its pressure line at their printed decimals. Without `VALIDATION_ROWS` the test is skipped, so CI never reads the rows; the command line tests check the arithmetic of the evaluation on synthetic rows. No run on the real input has passed it yet: the rows and records of the published run are not yet kept in a form the command line reads, and the table was measured before the [split](cli.md#split) got its salt, so until the table is rerun under the salted rule the step fails for its inputs, not for the model. A table rerun under the salted rule is a `--params fit-on-training` run: the records' values are not held out under it ([Split](models/validation.md#split)).

## 1.0.0 release

Release notes paragraph, pasted into the release:

> Export all your data before updating (Save options, Export all). Records saved by an alpha version whose shape has changed show as invalid records under Open, with the reason. Download one raw to fix it and import it again, or delete it.

## API contract

- `pnpm run api:check` compares the API document of the current routes with `apps/api/openapi.baseline.json` through `oasdiff breaking` and fails on any `ERR` finding. The CI `check` job writes the API document and runs the same oasdiff version in its container (`docker run`), not the npm script.
- A breaking change passes only when the same pull request rewrites the baseline: `pnpm --filter @rangefoundry/tools run api-baseline`. The baseline diff then shows the break in review. From 1.0.0 on, the pull request title also marks it (`feat(api)!:`), so release-please raises the major version.
- `pnpm run api:conformance` runs Schemathesis against the running API: no 5xx answer, and status codes, content types and response bodies as the document declares them. The CI `e2e` job runs the same Schemathesis version and checks in its container (`docker run`) against the compose stack, not the npm script.
