---

title: A burn coefficient factor per cartridge, on held-out powders
description: Whether one factor on the burn coefficient per cartridge, fitted on half of the powders and scored on the other half, lowers the held-out velocity error of handgun and rifle rows.
---

# A burn coefficient factor per cartridge, on held-out powders

## Question

[M3 interior model](../models/interior-m3.md) with the [powder fit](../models/interior-powder-fit.md): does one factor on the burn coefficient per cartridge, the same for every powder in it, lower the velocity error of powders it was not fitted on, for handgun and for rifle rows?

## Method

The [powder split](../models/validation.md#powder-split) of the validation protocol, crossed with its cartridge split. Another project reports such factors for autoloader and revolver cartridges with one burn coefficient per powder, fitted on half of the powders and tested on the other half ([ChamberSim Reloaded accuracy notes](https://github.com/Schildkroet/ChamberSim-Reloaded/blob/main/docs/ACCURACY.md), unverified). The cartridge split alone cannot score such a term, as a cartridge of the validation split has no row the fit read.

- Burn coefficients: each powder fitted on its training-split rows as `verify --params fit-on-training` fits them (velocity sigma 0.03). The energies are those of the records, with the caveat of [Split](../models/validation.md#split).
- Factor: for each cartridge of the validation split, from its rows of the powders of the `fit` half, at the burn coefficients above.
- Scored: the rows of the validation split of the powders of the `held` half, at the burn coefficients above, without the factor (before) and with the factor of their cartridge (after). No scored row is read by either fit.

A row counts only where both sides give a result; rows one side alone refuses are counted apart. Errors as on the validation page, overall, per source class and per barrel class (handgun under 300 mm, rifle). An estimated case capacity is not used, as in `verify`.

Accept rule, fixed before any result, the adoption rule of the [validation page](../models/validation.md#decisions): for both `maker-tested` and `independent`, the after median velocity error is at least 0.1 percentage points below the before one and the after P90 is not above it, and the velocity charge elasticity ratio of all rows moves not more than 0.05 further from 1 (not applied where either side has none). A class without numbers leaves the rule undecided. Pressure is reported and does not decide.

A group statistic stands on 5 rows at least; a smaller group prints its row counts only. The spread of the factors stands on 5 cartridges at least. The script prints no row, powder, cartridge, source, table name or factor of a cartridge.

Command, from the repository root after `pnpm run build`:

```sh
node apps/cli/scripts/burn-factor.mts --rows <rows.csv|folder> [--records <dir>]...
```

## Formulas

For a cartridge with $n$ used rows $i$ of the `fit` half at factor 1, the fitted factor $\hat f$ solves

$$\frac{1}{n} \sum_i \ln \frac{v_\text{model}(f\, B_i)}{v_i} = 0,$$

with $B_i$ the fitted burn coefficient of the row's powder and $v_i$ its printed velocity, found by bisection on $\ln f$ between $\ln 0.5$ and $\ln 2$ (a faster burn gives a higher velocity). The sum runs over the rows used at factor 1 that the model also runs at $f$. The factor applied is $f = \exp\left(\frac{n}{n + k} \ln \hat f\right)$ with $k = 20$ rows, so a factor on few rows is pulled toward 1. A cartridge under 20 such rows, or whose $\hat f$ lies outside 0.5 to 2, keeps 1. Row minimum and $k$ were fixed before any result on measured rows.

## Numbers

Pending: the owner runs the command on the load rows that are not in the repository. The held-out median velocity error of 5.70 % for handguns and 2.76 % for rifles ([how close a result is](../how-close.md)) was not measured on held-out powders, so the before line of this command need not reproduce it.

## Result

No change yet: no command applies the factor. The numbers decide adoption. An adopted factor would be fitted on all rows of a listed cartridge, stored with its source and row count, and applied only to the listed cartridges.

## Data basis

Measured: load rows that are not in the repository, aggregates only, once the owner's run is in.

## Where in the app

- `apps/cli/src/split.ts`, `powderHalfOf`, the powder split.
- `apps/cli/src/burn-factor.ts`, `cartridgeBurnFactor` and `withBurnFactor`.
- `apps/cli/scripts/burn-factor.mts`, the measurement.
- `apps/cli/src/before-after.ts`, the paired groups it shares with the [family priors](interior-family-priors-unseen-powder.md) check.

## Confidence

Low: no number yet.
