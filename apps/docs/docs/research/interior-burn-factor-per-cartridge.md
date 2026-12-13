---

title: A burn coefficient factor per cartridge, on held-out powders
description: Whether one factor on the burn coefficient per cartridge, fitted on half of the powders and scored on the other half, lowers the held-out velocity error of handgun and rifle rows.
---

# A burn coefficient factor per cartridge, on held-out powders

## Question

[M3 interior model](../models/interior-m3.md) with the [powder fit](../models/interior-powder-fit.md): does one factor on the burn coefficient per cartridge, the same for every powder in it, lower the velocity error of powders it was not fitted on, for handgun and for rifle rows?

## Method

The [powder split](../models/validation.md#powder-split) of the validation protocol, crossed with its cartridge split. Another project reports such factors for autoloader and revolver cartridges with one burn coefficient per powder, fitted on half of the powders and tested on the other half ([ChamberSim Reloaded accuracy notes](https://github.com/Schildkroet/ChamberSim-Reloaded/blob/main/docs/ACCURACY.md), unverified). The cartridge split alone cannot score such a term, as a cartridge of the validation split has no row the fit read.

The factor is the module `apps/cli/scripts/variants/cartridge-burn-factor.mts` of the [variant harness](../models/validation.md#variant-harness), a term per cartridge. The harness sets the protocol: a search on the training split with each source held out in turn, then one validation step on the powder split.

- Burn coefficients: each powder fitted on the training rows of the fold as `verify --params fit-on-training` fits them (velocity sigma 0.03). The energies are those of the records, with the caveat of [Split](../models/validation.md#split).
- Factor: for each cartridge, from its used rows at the burn coefficients above, an estimated case capacity not used, as in `verify`. In the search these are its training rows of the other sources; in the validation step, its validation rows of the powders of the `fit` half.
- Scored: in the validation step, the validation rows of the powders of the `held` half, by `m3` without the factor (the baseline) and with the factor of their cartridge. No scored row is read by either fit.

Accept rule, fixed before any result: the harness's, the adoption rule of the [validation page](../models/validation.md#decisions) with its physical checks and pressure clauses ([Variant harness](../models/validation.md#variant-harness)).

Each fold's fit gives the cartridges with a factor, those whose factor lies out of range, and the median, least and largest factor; the log holds the median, least and largest of each over the folds. Each factor stands on at least 30 rows of its cartridge. A fold's median, least and largest factor are null below 5 cartridges with a factor; from 5 on, the least and the largest factor are each one cartridge's factor, unnamed. The log names no row, powder, cartridge, source or table.

Command, from the repository root after `pnpm run build`:

```sh
node apps/cli/scripts/variant-harness.mts --rows <rows> --records <records> --log <search-log.json> apps/cli/scripts/variants/cartridge-burn-factor.mts
node apps/cli/scripts/variant-harness.mts --rows <rows> --records <records> --log <search-log.json> --validate apps/cli/scripts/variants/cartridge-burn-factor.mts
```

## Formulas

For a cartridge with $n$ used rows $i$ of the `fit` half at factor 1, the fitted factor $\hat f$ solves

$$\frac{1}{n} \sum_i \ln \frac{v_\text{model}(f\, B_i)}{v_i} = 0,$$

with $B_i$ the fitted burn coefficient of the row's powder and $v_i$ its printed velocity, found by bisection on $\ln f$ between $\ln 0.5$ and $\ln 2$ (a faster burn gives a higher velocity). The sum runs over the rows used at factor 1 that the model also runs at $f$. The factor applied is $f = \exp\left(\frac{n}{n + k} \ln \hat f\right)$ with $k = 30$ rows, so a factor on few rows is pulled toward 1. A cartridge under 30 such rows, or whose $\hat f$ lies outside 0.5 to 2, keeps 1. Row minimum and $k$ were fixed before any result on measured rows.

## Numbers

Pending: the owner runs the commands on the load rows that are not in the repository. The held-out median velocity error of 5.70 % for handguns and 2.76 % for rifles ([how close a result is](../how-close.md)) was not measured on held-out powders, so the baseline of the harness need not reproduce it.

## Result

No change yet: no command applies the factor. The numbers decide adoption. An adopted factor would be fitted on all rows of a listed cartridge, stored with its source and row count, and applied only to the listed cartridges.

## Data basis

Measured: load rows that are not in the repository, aggregates only, once the owner's run is in.

## Where in the app

- `apps/cli/src/split.ts`, `powderHalfOf`, the powder split.
- `apps/cli/src/burn-factor.ts`, `burnFactorOf` and its row rule `fewestFactorRows` and `shrinkageRows`.
- `apps/cli/scripts/variants/cartridge-burn-factor.mts`, the harness module.
- `apps/cli/scripts/variant-harness.mts`, the measurement, with the paired groups of `apps/cli/src/before-after.ts`.

## Confidence

Low: no number yet.
