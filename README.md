<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/src/assets/ballistics-dark.svg"><img src="apps/web/src/assets/ballistics-light.svg" width="360" alt="RangeFoundry Workbench"></picture></p>

# RangeFoundry Workbench

[![Sponsor](https://img.shields.io/badge/Sponsor-eikelandin-db61a2?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/eikelandin)
[![CI](https://github.com/RangeFoundry/workbench/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/RangeFoundry/workbench/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/RangeFoundry/workbench/badge)](https://scorecard.dev/viewer/?uri=github.com/RangeFoundry/workbench)
[![License: AGPL-3.0, see REUSE.toml](https://img.shields.io/badge/license-AGPL--3.0%20%2B%20REUSE-blue)](REUSE.toml)
[![Release](https://img.shields.io/github/v/release/RangeFoundry/workbench?filter=web-v*)](https://github.com/RangeFoundry/workbench/releases)
[![Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/hUCSjDYNaa)

Simulate a handload before you take it to the range: muzzle velocity, peak pressure against the C.I.P. limit, and the bullet's trajectory, from cartridge, bullet, powder and firearm records that each name their source. The same app summarizes a chronograph session and measures group size from a target photo.

It is for handloaders who want to see what a load does on paper, and for developers who want the same models as TypeScript packages or a REST API.

**Alpha version:** breaking changes are to be expected in pages, features, data and file formats.

## Try it

Open the [live demo](https://rangefoundry.github.io/workbench/), a static site: the calculations, your firearms and your photos stay in your browser. The [documentation](https://rangefoundry.github.io/workbench/docs/) covers each model, the data formats, the packages and the REST API.

To run it yourself, with Node (version in `.nvmrc`):

```sh
pnpm install
pnpm run build
pnpm run dev:static                        # web app on port 3000, reading data files, no API needed
PORT=3010 pnpm --filter @rangefoundry/api start  # REST API on 127.0.0.1:3010, HOST=0.0.0.0 for every interface
```

To host the web app, run `pnpm run pages:build` (set `PAGES_BASE_PATH` to the path it is served under, empty for a site root) and copy `pages/` to any static host. The REST API is the container image `ghcr.io/rangefoundry/workbench-api`, published with each API release (`docker run -p 127.0.0.1:3000:3000 ghcr.io/rangefoundry/workbench-api:<version>`). `docker compose up` (or `podman compose up`) builds and starts the API on port 3000 and the documentation on port 3002. The libraries `units`, `statistics`, `schema`, `svg-drawings`, `importers`, `catalog`, `ballistics`, `catalog-files` and `use-cases` are in `packages/` and tagged in [GitHub releases](https://github.com/RangeFoundry/workbench/releases). Setup and the dev container: [CONTRIBUTING.md](CONTRIBUTING.md).

## Data

The records in `packages/catalog/records/` hold one cartridge record per C.I.P. sheet, target faces, shooting federations and their disciplines, bullets, powders, case capacities and manufacturers. Bullet, powder and manufacturer records cite the maker's own publication, case capacity records cite Wikipedia (CC BY-SA 4.0) or published articles with publisher terms; powders carry model parameters fitted to the makers' load tables. Facts from third-party sources that state no license carry no project license; CC BY-SA 4.0 covers only the project's own results, contributor measurements, selection, structure and drawings (`packages/catalog/LICENSE`). The tests use invented records of their own (`tooling/test-kit/records/`), which the catalog refuses.

## Safety

Reloading ammunition is dangerous: excess pressure can destroy a firearm and injure or kill. This software helps you plan, simulate and document. It does not replace published load data, the instructions of your component and equipment makers, or safe practice.

- Results are simulations, not load data. Never use a result as a charge weight or as proof that a load is safe.
- Measured pressure and velocity can differ greatly from any simulation. The shown ranges do not include model error. The absence of a warning does not mean a load is safe.
- Catalogue data comes from maker and other publications, is transcribed or estimated, and can be wrong, out of date or differ from your lot. Each value shows its confidence and source. Check the values that drive pressure against the maker's current publication and measure what you can.
- Small input errors can change the predicted pressure greatly. Stored values may not match your components. Measure what you can: case capacity, bullet dimensions, seating depth, bullet jump, barrel and chamber dimensions, temperature.
- Start from the start charge published by the powder or bullet maker for your exact components. Work up in small steps and check every step yourself. Never exceed the published maximum.
- Measurements, statistics, group sizes, scores and records shown here can contain errors.

Reloading and shooting are at your own risk: you are responsible for your inputs, loads and safety checks.

## Community and contributing

- Questions and ideas: [GitHub Discussions](https://github.com/RangeFoundry/workbench/discussions) and [Discord](https://discord.gg/hUCSjDYNaa).
- Bugs, features and record requests: [issues](https://github.com/RangeFoundry/workbench/issues/new/choose).
- How to contribute: [CONTRIBUTING.md](CONTRIBUTING.md).
- Security reports: [security policy](https://github.com/RangeFoundry/.github/blob/main/SECURITY.md).
- Releases and versions: [release.md](apps/docs/docs/release.md).

## License

- Code and documentation (apps, packages, tools, tests, scripts, the training code, the docs site with its examples and the Markdown files): AGPL-3.0-or-later, see [LICENSE](LICENSE). The design tokens (`packages/design-tokens/`), which other projects use, are MIT.
- Data records (`packages/catalog/records/`): a source that states its own license in `license` keeps it. Data from a third-party source that states no license carries no project license (`LicenseRef-Published-Facts`): the project claims no rights in third-party facts and grants none, and the source's terms apply. CC BY-SA 4.0 covers only the project's own results and contributions: fitted, derived and computed values, data contributors measured and submitted themselves, and the project's selection, structure and drawings (see [packages/catalog/LICENSE](packages/catalog/LICENSE)).
- The RangeFoundry Workbench name and logo: no open license, see [LICENSES/LicenseRef-Brand.txt](LICENSES/LicenseRef-Brand.txt) and [NOTICE](NOTICE).
- The hole-detection model weights and the synthetic training photos: CC-BY-SA-4.0, see [LICENSES/CC-BY-SA-4.0.txt](LICENSES/CC-BY-SA-4.0.txt).
