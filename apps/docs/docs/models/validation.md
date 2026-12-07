---

title: Model validation
description: What "validated" means for a model of this project, the held-out protocol that earns it, the decisions behind the thresholds and the words the documentation may use for a result.
---

# Model validation

A model is called validated only when its prediction was compared with measured values it was not fitted to, by a fixed protocol, and the numbers of that comparison are printed next to the word. Results are simulations, never load data, and nothing on this page is a statement about a particular load.

## Protocol

Measured chronograph rows are never published and are not in the repository. Anything published from them is an aggregate (see the last row of [Decisions](#decisions)).

### Split

The first byte of the SHA-256 of the UTF-8 text `<salt>:<lower-case cartridge id>`, with the salt `2026-11-12`, assigns every row to a split. A row has the split of its cartridge, so one cartridge never appears on both sides of a comparison.

| Split      | First byte | Use                                     |
| ---------- | ---------- | --------------------------------------- |
| Test       | 0 to 50    | Sealed: one final run per model version |
| Validation | 51 to 101  | Every change to model code              |
| Training   | 102 to 255 | Fitting, and the width of the interval  |

The test split is run once per model version, at release, with the model version hash printed in the pull request or the release notes. A run on the test split never guides a model change; a change made after looking at it needs a new version and gives up that split's claim for the earlier one.

The salt dates from 2026-11-12. The rule before it had none, and its test split was read for eight model versions, so it is spent and every cartridge was assigned again ([research entry](../research/validation-split-salt.md)). A result of the earlier rule is not compared with one of this rule. The powder records, the friction constants and the start-pressure rule were fitted on the earlier rule's training rows, which hold cartridges of this rule's validation and test splits, and no command line option refits the friction constants or the start-pressure rule. So under this rule only a run with `--params fit-on-training` is held out, and only for the values its fit sets.

### Metrics

All errors are absolute relative errors. For the muzzle velocity the error of a row is $|v_\text{model} - v_\text{printed}| / v_\text{printed}$, and the same for the peak pressure of rows that carry one.

- Median and 90th percentile (P90) of the error, over the rows the model gave a result for.
- Rows the model did not run are counted by reason, next to the metrics. A model that refuses rows would otherwise look better.
- Interval coverage: the share of rows whose printed value lies inside the 90 % interval the model states for it, the model velocity times $(1 \pm h)$. The half width $h$ is set per barrel class (handgun under 300 mm, rifle): the 90th percentile of $|v_\text{model} - v_\text{printed}| / v_\text{model}$, the distance the coverage tests, over the training rows of the class. Handgun and rifle rows differ in error and in their share of each split, so on the training rows one half width over both would be too wide for rifle rows and too narrow for handgun rows. The half width is the 90th percentile of the class's training rows, so about 90 % of them lie inside on many rows and fewer on few; on rows outside the training split the coverage can be lower. The half width comes from the training split and is not a prediction interval.
- Charge elasticity: whether the model follows a charge ladder. A group is the used rows of one cartridge, bullet (of a stand-in bullet also its printed text), powder and source table with at least three distinct charges. Per group, the least-squares slope of $\ln v$ on $\ln m_\text{charge}$ is taken for the model values and for the printed values of the same rows, and the same for the peak pressure over the rows that print one and whose model peak is above 0. The elasticity reported is the median slope over the groups, of the model and of the printed values, with the number of groups. The ratio is the model median over the printed median (a ratio of the two medians, not a median of per-group ratios): 1 means the model's velocity or pressure rises with the charge as the printed rows do, below 1 that it rises less.
- One-sided conformal pressure upper bound: over used held-out rows that carry a printed peak pressure in bar and a positive model peak, the signed relative excess $s_i = (p_{\text{printed},i} - p_{\text{model},i}) / p_{\text{model},i}$ is grouped by source table (`table`, or `unstated` without one) into $G$ non-empty groups so every source carries equal weight regardless of row count. With empirical CDF $\hat F_g(t)$ for group $g$, the one-sided level $(1 - \alpha)$ upper bound (default $1 - \alpha = 0.9$, clamped at 0) is:

$$
s_i = \frac{p_{\text{printed},i} - p_{\text{model},i}}{p_{\text{model},i}}, \qquad
q_{1-\alpha} = \inf\left\{t \in \mathbb{R} : \frac{1}{G+1}\sum_{g=1}^{G} \hat F_g(t) \ge 1 - \alpha\right\}, \qquad
b = \max(0,\; q_{1-\alpha})
$$

Code: `packages/statistics/src/conformal.ts`, `conformalUpperBound`, `conformalMinGroups`; `apps/cli/src/metrics.ts`, `pressureBoundOf`, `signedPressureExcess`.

The denominator $G + 1$ gives finite-sample group-exchangeable coverage (related to the pooled-CDF formulation of [Dunn 2023](../bibliography.md#dunn-2023) and the hierarchical conformal framework of [Lee 2023](../bibliography.md#lee-2023)) and requires at least `conformalMinGroups(1 - alpha)` source groups ($G \ge 9$ at 90 %). Calibration runs on held-out rows (`split`, or out-of-fold predictions with `--folds`), never on in-sample training rows. Coverage (`coverage` over rows, `groupCoverage` unweighted across source groups) is scored by leave-one-source-out conformal calibration ($G \ge 10$ at 90 %) alongside `underPredicted`, the share of rows with $s_i > 0$. Under `--folds` (grouped by cartridge), no cartridge enters its own fit and no source enters its own conformal calibration, though another cartridge from the same source can appear in the other four folds of the fit. Result and confidence: improved (on real held-out load rows under the salted split rule `2026-11-12` with `--params fit-on-training`, model version `a98a28ce331f3de54e073c6acaac2412eb4ab41d5b9036c50f455ac6c5e1b62f`, the validation split holds 1,120 pressure rows across 5 cartridges and 7 source tables, with median pressure error 32.0 %, P90 118.4 %, 34.8 % under-predicted rows, and `upperBound: null` because 7 is below the 9 groups needed; five-fold cross-validation `--folds`, model version `85a36960bb20f5ec73cad6f6a16fc5232c6d0b975968c1fa7f66d6d933780652`, spans 5,756 out-of-fold pressure rows across 18 cartridges and 9 source tables, with median 23.7 %, P90 95.5 %, 34.3 % under-predicted rows, and `upperBound: +189.1 %` at the 9-group boundary with `coverage: null` because leave-one-source-out needs 10 groups; confidence high on the estimator, medium on the validation P90 over 5 cartridges, and low on a source-grouped 90 % conformal bound until at least 10 independent pressure-printing source tables exist; [research log](../research/interior-pressure-confidence-label.md)).

- Each metric is reported for all rows of the split, per powder and per powder family.

### Command

```sh
pnpm run build
node apps/cli/dist/bin.js verify --rows <rows> --records <records> --params fit-on-training --split validation
node apps/cli/dist/bin.js verify --rows <rows> --records <records> --params fit-on-training --split test --final
```

`--params fit-on-training` is part of both commands because the powder records were fitted on the training rows of the earlier rule, so a run with `--params records` is not held out under the salted rule ([Split](#split)). `--json` gives the result as data; `--group-by powder` and `--group-by family` give the groups; `--leave-one-powder-out` gives the line of the powder not in the fitted set (`notInFittedSet`), which fills the last row of the results table. The second command is the sealed run and is refused without `--final`. A change to the model is judged with `compare --baseline <verify.json> --candidate <model>` on the same rows. The row and column format and the model version hash are defined on the [command line](../cli.md) page.

The repository holds no measured rows. The command line tests run on synthetic rows built from the model itself, so they test the arithmetic of the evaluation and not the model. Before a release, a test reruns the table below from the rows file ([Releases](../release.md#validation-results)).

## Results

A local run of `verify --json` on load rows that are not in the repository, with one interval half width for all rows (the 90th percentile of the error against the printed velocity), validation split of the rule without a salt (in force until 2026-11-12, [Split](#split)), model version `67d67adfce3ebe7c390bd6630a9a508726dfd85f52ac8f00cd9958a458f187bd`, with the powder parameters of the records (`--params records`). Each cell is a local run. The table is updated by hand at each release; today's command line splits by the salted rule and does not rerun it.

| Group                                        | Cartridges    | Rows          | Median velocity error | P90 velocity error | Interval coverage |
| -------------------------------------------- | ------------- | ------------- | --------------------- | ------------------ | ----------------- |
| All                                          | 11            | 10,497        | 3.32 %                | 8.87 %             | 89.6 %            |
| Family double base, ball                     | 11            | 3,326         | 3.89 %                | 9.59 %             | 88.0 %            |
| Family double base, extruded                 | 11            | 1,179         | 2.82 %                | 7.58 %             | 92.5 %            |
| Family single base, extruded                 | 11            | 3,727         | 3.04 %                | 8.55 %             | 90.3 %            |
| Family base not stated, extruded             | 9             | 285           | 2.56 %                | 6.07 %             | 97.5 %            |
| Family base and form not stated              | 11            | 1,466         | 2.98 %                | 7.56 %             | 92.2 %            |
| Per powder (one line each)                   | not published | not published | not published         | not published      | not published     |
| Not in the fitted set (leave-one-powder-out) | no data       | no data       | no data               | no data            | no data           |
- Rows: 16,871 in the split, 10,497 used; not used: 5,583 without a case capacity, 639 refused by the model, 120 without powder parameters, 32 without a bullet shape.
- Families: 514 rows of families with fewer than 5 cartridges or a single source are merged into "other", which is not reported. Per powder lines are not published: a single powder's rows can make the line attributable.
- Inputs the rows do not carry: the bullet is a stand-in per cartridge and bullet mass, with the length from a fit of length over mass and diameter of the bullet records; a row without a barrel length takes the median printed barrel of its cartridge, else 610 mm (case longer than 33 mm) or 120 mm.
- A powder without rows gets no value, so the leave-one-powder-out line reports no data and the count of powders without a value. A family median estimate of such a powder measured a median velocity error of 15.7 %, a P90 of 61.7 % and 31.9 % coverage, too weak to show ([command line](../cli.md#powder-not-in-the-fitted-set)).
- The validation run took 47 s on a shared 16-core host.

Pressure, rows that carry a printed peak pressure in bar (piezo, transducer, C.I.P. or unstated method; CUP rows have no pressure):

| Group                                        | Rows    | Median pressure error | P90 pressure error |
| -------------------------------------------- | ------- | --------------------- | ------------------ |
| All                                          | 4,060   | 15.0 %                | 38.1 %             |
| Not in the fitted set (leave-one-powder-out) | no data | no data               | no data            |

Not measured: the sealed test split of the salted rule (the earlier rule's test split gave the baseline of median 3.4 %, P90 9.0 % and is spent), by-session checks, a fit of each powder from rows.

### Pooled powder fit

A local run of the [pooled fit](interior-powder-fit.md#pooled-fit-over-rifles-powders-and-lots) on the same kind of load rows, outside the repository, under the split rule without a salt. The split was fixed before any result was seen, and the sealed test split was not read.

- Sessions: the rows of one table, cartridge, powder, bullet mass and type, barrel and overall length. Rifle: table, cartridge and barrel. Lot: table.
- Fit: 516 training-split sessions (952 rows) of 100 powders, 356 parameters. Each powder has a burn coefficient prior centered on its record value, log sigma 0.3. Without it, powders whose velocity barely moves with the burn coefficient left the fit `unresolved`.
- Calibration of the model error: 329 other training-split sessions (627 rows). Every row has a velocity sigma of 1 % (an assumption: the rows print no spread).
- Held out: 343 validation-split sessions (633 rows). Their cartridges are not in the fit, so every one is a rifle the fit has not seen.

| Group                        | Sessions | Rows | Median velocity error | P90 velocity error | 90 % interval coverage |
| ---------------------------- | -------- | ---- | --------------------- | ------------------ | ---------------------- |
| Pooled fit, held out         | 343      | 633  | 2.85 %                | 7.84 %             | 92.9 %                 |
| Record parameters, same rows | 343      | 633  | 3.02 %                | 7.83 %             | not stated             |

The targets of median 1 % and P90 2 % are not met. The estimated relative model error is 5.3 %, and it dominates the intervals.

## Decisions

Each row's default stays in force until it is changed.

| Question                                       | Options                                                                          | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Reasoning                                                                                                                                                                                                                                                                       | Cost of being wrong                                                                                   | Default                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Which models may be called validated           | All interior outputs; velocity of the powder fit only; none until 1.0            | The interior velocity prediction of the powder fit, for charges not fired, and only with the held-out numbers next to the word. Pressure is reported where rows carry it and never called validated. The exterior model is verified, a different word                                                                                                                                                                                                                                                                                                     | The velocity of an untested charge of a fitted powder is what the rows measure. Pressure printed in a source is a sample under its own conventions. The exterior model has no measured trajectories in the data, only closed forms and independent integrations to compare with | Low: a model is added to the list when it has held-out numbers                                        | As recommended                                                                      |
| Thresholds                                     | Median 1 % and P90 2 % as claims; as targets for adopting a change; no threshold | Median 1 % and P90 2 % are targets. A model change is adopted when the validation median falls by at least 0.1 percentage points and P90 does not rise, unless it moves the velocity charge elasticity ratio of all rows further from 1 by more than 0.05: a change with $\lvert r_\text{candidate} - 1 \rvert - \lvert r_\text{baseline} - 1 \rvert > 0.05$ is not adopted. Where either side has no ratio, this clause is not applied and the pull request says so. No threshold claim until `verify` has produced the baseline on the validation split | A claim fixed before the baseline exists is a guess; the adoption rule only needs a before and an after on the same rows                                                                                                                                                        | A wrong threshold blocks a good change or admits a bad one, and it is corrected by editing one number | Report the result as it is                                                          |
| Powders without rows                           | Report nothing; report the error of fitted powders; leave-one-powder-out         | Leave-one-powder-out as its own line, labeled "powder not in the fitted set". Its P90 is the 90th percentile of the held-out errors of that powder, as defined under Metrics. The half width of the interval shown for an unseen powder is a separate value and is not called P90                                                                                                                                                                                                                                                                         | A powder with no rows has nothing to be held out from; leaving a powder out of the fit and predicting it is the only direct measurement of that case                                                                                                                            | Low: the line stays empty and the interval stays as it is                                             | A powder without rows gets no value; the line reads "no data" ([Results](#results)) |
| Where the numbers live and when they are rerun | Generated on every build; hand-updated page; release notes only                  | The numbers table of this page, updated by hand at each release from `verify --json`. The validation split on every change to model code, the sealed test split once per model version at release                                                                                                                                                                                                                                                                                                                                                         | Rows are not in the repository, so a build cannot regenerate the table. The version hash ties a number to the code that produced it                                                                                                                                             | Low                                                                                                   | As recommended                                                                      |
| What the app says                              | New on-screen claim; none                                                        | Nothing new inside the fitted domain. Outside it the existing interval or refusal text stands                                                                                                                                                                                                                                                                                                                                                                                                                                                             | The words of this page are for the documentation. A screen claim needs its own wording review                                                                                                                                                                                   | Low: a claim can be added later                                                                       | No new on-screen claim                                                              |
| Publishing aggregates                          | Publish every group; merge small groups                                          | Source composition is reviewed for every published group, per powder groups included. A powder family with fewer than 5 cartridges in the rows is merged into "other", which is not a guarantee that no source can be recovered                                                                                                                                                                                                                                                                                                                           | Rows of one source can make a group attributable whatever its size                                                                                                                                                                                                              | A published group can be merged afterwards, a recovered source cannot be taken back                   | 5; another value may be set                                                         |

## What the documentation may say

May say, with the numbers of a run and nothing else added:

> Held-out median error X percent, P90 Y percent on N rows of powder family F, model version H.

Where X, Y, N, F and H are the values of one `verify` result on one split. A result on the test split says so. Say "held-out" only of a run that is held out under the split rule it was run under, and name that rule when it is not the salted one. Under the salted rule that is a run with `--params fit-on-training`, and only for the values its fit sets.

May not say:

- "Accurate", "reliable" or "validated" without the numbers beside the word.
- "Safe", in any form, with or without numbers.
- That a result is "within" a bound for a particular load, charge, rifle or lot.
- Anything about pressure as load data, or any charge to use. A pressure error is a number about the model and the printed values.
- A threshold as a result before `verify` has produced the number.

## Limits

- The error is against printed values, which carry their own conventions and scatter. A small error is agreement with the printed rows, not an accuracy of the physical quantity.
- The interval is built from training rows of the same model. It describes how far the model sat from printed values in the past and is not a prediction interval for the inputs of one load.
- Held-out cartridges stand for cartridges the fit has not seen, not for every rifle, lot or temperature.
- The held-out error next to the known sources of variation of a load, split by rifle and handgun: [How close a result is](../how-close.md).
- With few cartridges in a family the metrics of that family are noisy; the aggregate rule above hides them rather than correcting them.

## Sources

- [JCGM 100:2008](../bibliography.md#jcgm-100-2008): the law of propagation of uncertainty behind the fit's prediction interval, which the coverage tests.
- [Dunn 2023](../bibliography.md#dunn-2023) and [Lee 2023](../bibliography.md#lee-2023): hierarchical and group-wise conformal prediction behind the one-sided peak-pressure upper bound.
- The [powder fit](interior-powder-fit.md) and [peak-pressure range](interior-pressure-range.md) pages describe the models whose outputs are compared.
- Research log: [burn law constants](../research/interior-burn-law-constants.md), [pressure exponent per powder family, leave one powder out](../research/interior-exponent-per-family-unseen-powder.md), [a new sealed test split by a hash salt](../research/validation-split-salt.md), [pressure confidence label and conformal upper bound](../research/interior-pressure-confidence-label.md).
