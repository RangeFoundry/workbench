# @rangefoundry/cli

The `rangefoundry` command runs the compute operations of the RangeFoundry API offline, and verifies, compares and fits the interior ballistics model on files of load rows. Its results are simulations, not load data.

## Install

With Node 26 or later:

```sh
npm install --global @rangefoundry/cli
```

From a clone of the repository, with pnpm:

```sh
pnpm install
pnpm run build
node apps/cli/dist/bin.js run interior --input apps/cli/examples/interior.json
```

## Use

```sh
rangefoundry operations
rangefoundry run interior --input "$(npm root --global)/@rangefoundry/cli/examples/interior.json"
rangefoundry verify --rows rows.csv
rangefoundry --help
```

- Records: the catalog bundle of `@rangefoundry/catalog` by default. `--records <dir>` (repeatable, or `BALLISTICS_RECORDS`, joined by `:`, on Windows `;`) adds the records of a folder to it; a first folder with every kind directory, as `packages/catalog/records` of a clone, replaces the bundle.
- Output: JSON when stdout is not a terminal or with `--json`, a table on a terminal.

## Exit codes

| Code | Meaning                                                       |
| ---- | ------------------------------------------------------------- |
| 0    | A result was written                                          |
| 1    | A run the command refuses by its rules                        |
| 64   | A command line that does not hold                             |
| 65   | Data that does not parse, validate or give what the run needs |
| 66   | A path that does not exist or cannot be read                  |
| 70   | An internal error                                             |

Reference: [Command line](https://rangefoundry.github.io/workbench/docs/cli/).

Changes: https://github.com/RangeFoundry/workbench/blob/main/apps/cli/CHANGELOG.md

License: AGPL-3.0-or-later
