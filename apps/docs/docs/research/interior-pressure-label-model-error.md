---

title: The pressure label and the held-out pressure error
description: Why the label of a powder fit's peak-pressure range now includes the model's held-out pressure error, the numbers on the validation split of the salted rule, and why no calibrated bound by cartridge exists yet.
---

# The pressure label and the held-out pressure error

## Question

[Powder fit](../models/interior-powder-fit.md#confidence-label): the label of the peak-pressure range read `tight` at a half width of up to 10 %, built from the assumed uncertainties of the fixed inputs and holding no model error, while the held-out pressure error was several times wider. What error has the model shown on held-out rows, can a calibrated upper bound be set from it, and how wide must the label read?

## Method

Fixed before any number of this entry was read:

- Rows: published load tables that are not in the repository, rows of the test split dropped before they were read, under the salted split rule ([split](../models/validation.md#split)). Run: `verify --params fit-on-training --split validation`, the only run held out under the salted rule, for the burn coefficients it fits. The test split was not read.
- Quantity: per row that prints a peak pressure in bar, the ratio $r$ of the printed to the model peak, minus 1. It is a half width over the model peak, the unit of the label's $h$.
- Calibrated bound: a one-sided split-conformal 90 % bound of $r$ over cartridges, the unit of the split, each cartridge scored by its largest $r$ (`pressureBand.upper` of the [command line](../cli.md#pressure-around-the-model)).
- Interim floor, until that bound exists: the 90th percentile of $|r|$ over the held-out rows (`pressureBand.halfWidth`), rounded up to a whole percent. The label is set from the larger of the range's half width and this floor, so it can only read wider than before.
- Second checks, not used to set a number: the training split of the same run (other cartridges; the fit read their velocities, not their pressures) and the cross-validation by cartridge of the command line (`verify --folds`), which scores every training and validation row by a fit without its fold.

## Formulas

With $p_\text{p}$ the printed and $p_\text{m}$ the model peak pressure of a row, $r = p_\text{p} / p_\text{m} - 1$. The floor is $e = \lceil 100\, Q_{0.9}(|r|) \rceil / 100$ over the held-out rows, with $Q$ the percentile by linear interpolation between the closest ranks. The label is the class of $\max(h, e)$.

Split conformal prediction ([Lei 2018](../bibliography.md#lei-2018)) gives, for $n$ exchangeable calibration units with scores $s_1 \le \dots \le s_n$, the bound $s_{(k)}$ with $k = \lceil (n + 1)(1 - \alpha) \rceil$: a new unit's score stays at or below it with a probability of at least $1 - \alpha$. Rows of one cartridge share its errors, so the unit is the cartridge, not the row ([Dunn 2022](../bibliography.md#dunn-2022) treat prediction for such groups); its score $s = \max r$ over its rows makes the bound hold for every row of a new cartridge. At $\alpha = 0.1$ the rank exists only for $n \ge 9$.

## Numbers

Model version `a98a28ce331f3de54e073c6acaac2412eb4ab41d5b9036c50f455ac6c5e1b62f`, salt 2026-11-12, validation split, `--params fit-on-training`:

| Quantity                                            | Value                        |
| --------------------------------------------------- | ---------------------------- |
| Rows that print a pressure in bar, and cartridges   | 1,120 rows, 5                |
| Pressure error against the printed value, median    | 32.0 %                       |
| Pressure error against the printed value, P90       | 118.4 %                      |
| P90 of $\lvert r \rvert$, the floor before rounding | 64.5 %                       |
| Rows printed above the model                        | 34.8 %                       |
| Rows printed more than 65 % above the model         | 6.3 %                        |
| Largest $r$                                         | +201.6 %                     |
| Calibrated bound by cartridge                       | none: 5 cartridges, 9 needed |

The rows held within plus and minus 65 % of the model per cartridge: 81.3 %, 90.4 %, 97.4 %, 97.5 % and 100 % of each cartridge's rows.

Second checks with the floor of 65 %:

| Rows                                               | Cartridges | Pressure rows | Within plus and minus 65 % | Largest $r$ |
| -------------------------------------------------- | ---------- | ------------- | -------------------------- | ----------- |
| Training split, same run (in the fit for velocity) | 13         | 4,937         | 94.3 %                     | +184.6 %    |
| Training and validation, `verify --folds`          | 18         | 5,756         | 92.2 %                     | +189.1 %    |

The folds run (model version `85a36960bb20f5ec73cad6f6a16fc5232c6d0b975968c1fa7f66d6d933780652`, 5 folds by cartridge) scores each row by a fit without its fold, so fewer rows are used, most of the missing ones because a powder seen only in their fold has no model there (11,883 rows used against 12,496 of the two splits above, 5,756 pressure rows against 6,057): `pressureBand.halfWidth` 59.9 %, below the floor of 65 %; per cartridge the rows within plus and minus 65 % range from 69.0 % to 100 %. Its `upper` of +189.1 % is the largest of the 18 scores and is cross-conformal, so it is no bound with the guarantee above.

The label of a range before and after: before, a range of half width up to 10 % read `tight`, up to 25 % `moderate`; after, every range reads `loose`, since the floor of 65 % lies above 25 %. No label reads narrower than before.

## Result

No change of the model's error. Adopted: the label includes the held-out pressure error as a floor of 65 %, the tuning screen says so beside the range with the rows and cartridges it rests on and the largest held-out excess (+202 %, rounded up), and the command line reports `pressureBand` so the floor and the bound are measured again with every model change. The calibrated bound is not adopted: with 5 cartridges on the validation split it does not exist. Documented as limits:

- The floor is a statement about rows, not a bound for a new cartridge; 3 of the 5 held-out cartridges have a row more than 65 % above the model.
- The run is held out only for the burn coefficients its fit sets. The friction constants, the start-pressure rule and the other record values were fitted on rows that hold this validation split's cartridges ([split](../models/validation.md#split)), so the error measured is if anything smaller than on rows nothing has seen.
- The label sits on a user's own ladder fit (`fitPowder`), which `verify` does not score: the floor is the error of the model's pressure after a fit to printed velocities, carried over to that fit. A pressure row in the user's ladder does not lower it, since no held-out result shows that it should.
- A new rifle, lot or temperature is not represented by a held-out cartridge ([limits](../models/validation.md#limits)).
- The workbench shows no label: a saved fit stores it (`confidence` of the user powder), and no screen reads it. Fits saved before keep the label of the earlier rule.
- Once a validation split holds 9 or more cartridges with pressure rows, the calibrated bound replaces nothing by itself: the floor becomes the larger of the half width and the bound.

## Data basis

Measured: load tables that are not in the repository, as aggregates of the validation and training splits only.

## Where in the app

- `packages/ballistics/src/interior/fit-confidence.ts`, `powderConfidenceRules` (`modelError`) and `powderConfidence`.
- `apps/web/src/components/powder-tune.tsx`, the pressure range lines of `FitResult`.
- `apps/cli/src/metrics.ts`, `pressureBandOf`.
- Pages: [powder fit, confidence label](../models/interior-powder-fit.md#confidence-label), [validation, pressure around the model](../models/validation.md#pressure-around-the-model), [command line](../cli.md#pressure-around-the-model).

## Confidence

Low for the number as a bound for a new cartridge: it rests on 5 cartridges, its rows are correlated within each, and the largest held-out row lies three times further out. High that the label no longer reads narrower than the model has shown, since it can only widen.
