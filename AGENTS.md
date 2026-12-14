# Agent manual

Ballistics: a web app, a REST API, a CLI and libraries for handloading, whose results are simulations, not load data.

## Commands

Run them in the dev container (`.devcontainer/`): `devcontainer exec --workspace-folder . <command>`. Where the host has Podman with podman-compose and no `docker` command, add `--docker-path podman` to `devcontainer up` and `devcontainer exec` (without it `exec` exits 1 and prints nothing), and `--docker-compose-path podman-compose` to `up`. Each checkout gets its own Compose project, `rangefoundry-<folder name>-<first 12 hex characters of git hash-object of its physical path>` (`initializeCommand` writes it to `.devcontainer/.env`); a set `COMPOSE_PROJECT_NAME` overrides it.

- Install: `pnpm install` (also the pre-commit hook: Oxlint and Biome on the staged files).
- Build: `pnpm run build`. The workspaces import each other's `dist/`, so build before a typecheck or a test.
- Typecheck `pnpm run typecheck`, lint `pnpm run lint`, format and safe fixes `pnpm run format`.
- Tests: `pnpm test` (all but the browser tests). End-to-end: `E2E_RECORDS=tooling/test-kit/records pnpm --filter @rangefoundry/catalog run build` (the test fixtures join the catalog bundle; build the catalog again without it before anything else), `pnpm run static:build`; then, each left running, `pnpm run pages:serve` (the export, port 3003) and `pnpm --filter @rangefoundry/api start` (the API, port 3000); then `pnpm run test:e2e`.
- Records `pnpm run data:validate`; API contract `pnpm run api:check`, and `pnpm run api:conformance` against a running API.
- Changed-files check: `pnpm run check:changed` (after `git fetch origin`): build, typecheck, lint, the German catalogue, knip and the comment check, then the tests CI's plan ([`apps/web/scripts/ci-plan.mts`](apps/web/scripts/ci-plan.mts)) picks for the changes since `origin/main`, uncommitted ones included.

## Before you push

- Run `pnpm run check:changed` after your last edit, right before every push. Never use `--no-verify`.
- Don't poll CI: wait with `gh run watch <run-id> --compact --exit-status` or `gh pr checks --watch`.
- `main` stays releasable. A red `main` is fixed before anything else merges.

## Code

- Reuse before reimplementing: before you write new logic, look for code that already does it, and extend that instead of building a parallel version. Generalize code at its second caller, not its first.
- Don't reinvent the wheel: when a well-maintained open-source package solves the problem (recent releases, a license in `allow-licenses` of [`.github/dependency-review-config.yml`](.github/dependency-review-config.yml), a small size), use it instead of writing our own, and name it and the reason in the pull request. A few lines of our own still beat a new dependency.
- Comments only where the code cannot say it: one line, the why, not the how. `pnpm run check:changed` and CI fail a new multi-line comment outside the doc comments of the published API, and a reworded comment that drops a link, issue or decision reference ([`tools/src/comment-lines.ts`](tools/src/comment-lines.ts)).
- Names: never call a file, folder or module `utils`, `helpers`, `common`, `misc` or `shared`. Name it after what it contains. A file that wants such a name has more than one job: split it.
- UI: colors, spacing and sizes come from the tokens: the palette in [`tokens.css`](packages/design-tokens/css/tokens.css) of `@rangefoundry/design-tokens`, the other CSS custom properties of the stylesheets in [`apps/web/src/styles/`](apps/web/src/styles) and the control sizes of [`apps/web/src/lib/theme.ts`](apps/web/src/lib/theme.ts), on Mantine components. No new colors, font sizes, spacing or shadows when a token already covers the role. The color tokens of [`tokens-app.css`](apps/web/src/styles/tokens-app.css) live in its first `:root` block, and each with its own light value also takes a dark one: `pnpm run lint` fails without it ([`dark-tokens.mts`](apps/web/scripts/dark-tokens.mts)). It also fails a spacing, font size or control height off the scale ([`scale.mts`](apps/web/scripts/scale.mts)); a value that must stay off it takes `/* off-scale: <why> */` on its line.
- Wording: results are simulations, not load data. No text calls a load or a result safe.
- Screenshots: attach them to the pull request or upload them as a CI artifact, never commit them. `pnpm run lint` fails a tracked image outside the folders that ship images ([`tracked-images.ts`](tools/src/tracked-images.ts)).

## Tests

- Do not add tests by default. Add one only when it fails if your change is reverted, hardcodes its expected values (never computed by production code, locale files or mocks), and runs at the single layer that owns the behavior.
- Never test copy or translations, CSS classes, constants, third-party libraries, private state, timing or call counts. When you touch such a test, delete it instead of updating it.
- Coverage has floors. A package whose `test` script runs `--coverage` has one in `coverage.thresholds` of its `vitest.config.ts`; `pnpm test` fails below it. The lines a pull request changes in those packages, as far as their coverage measures them, have one in `floor` of [`changed-lines.ts`](tools/src/changed-lines.ts); `pnpm run check:changed` and CI fail below it. The floors are fixed: 80 percent, 70 for branches; a package below that has its measured value rounded down to a multiple of 5 until it reaches them ([Testing](https://github.com/LandinHaus/handbook/blob/main/docs/testing.md#coverage)).
- A test written only to reach a floor breaks the rules above.

## Every change considers

- Current browsers and phones: the versions and widths of [Supported browsers](apps/docs/docs/browsers.md) (320 and 390 CSS px).
- Installing and offline: the app ships a web app manifest ([`apps/web/src/lib/web-manifest.ts`](apps/web/src/lib/web-manifest.ts)) and a service worker ([`apps/web/src/sw.ts`](apps/web/src/sw.ts)) that serves it offline after the first visit. The e2e projects block the worker; a spec that needs it sets `serviceWorkers: 'allow'`.
- English and German: every interface text goes through the catalogs of [Translating the interface](apps/docs/docs/translating.md).

Footguns, read before changing the area:

- [e2e: clicks, hovers and timing](docs/agents/footguns/e2e-clicks.md)
- [The pinned Playwright image](docs/agents/footguns/playwright-image.md)
- [Releases (release-please)](docs/agents/footguns/release-please.md)

## Pointers

- [CONTRIBUTING.md](CONTRIBUTING.md): setup, rules, commits and pull requests, releases.
- [GLOSSARY.md](GLOSSARY.md) and [docs/agents/domain.md](docs/agents/domain.md): the terms to use.
- [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md): where work items live.
- [CI tools](apps/docs/docs/ci-tools.md).
