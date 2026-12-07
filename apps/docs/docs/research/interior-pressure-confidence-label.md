---

title: Pressure confidence label and conformal upper bound
description: "Result: improved (118.4 % held-out salted validation pressure P90 default floor adopted, plus group-wise conformal upper bound in the CLI and explicit model-error display in the web UI). Confidence: high on the conservative floor and conformal estimator, medium on the validation P90 over 5 cartridges, low on a source-grouped 90 % conformal bound until at least 10 independent pressure-printing source tables exist."
---

# Pressure confidence label and conformal upper bound

## Question

[Powder fit](../models/interior-powder-fit.md#confidence-label) and [Model validation](../models/validation.md): how do we stop the peak-pressure confidence label (`tight`, `moderate`, `loose`) from reading narrower than the model's held-out peak-pressure error, and what does one-sided source-grouped conformal calibration produce on held-out load rows under the salted split rule?

## Method

Three evaluations were run; the sealed test split was never read:

1. **Real held-out load rows under the salted split rule (`splitSalt: 2026-11-12`)**: evaluated locally outside the repository against published load rows (catalog bundle case capacities; test split dropped before read) with `verify --split validation --params fit-on-training` (1,120 pressure rows in bar across 5 cartridges and 7 source tables, model version `a98a28ce331f3de54e073c6acaac2412eb4ab41d5b9036c50f455ac6c5e1b62f`) and 5-fold cartridge-grouped cross-validation `verify --folds` over training and validation rows (5,756 out-of-fold pressure rows across 18 cartridges and 9 source tables, model version `85a36960bb20f5ec73cad6f6a16fc5232c6d0b975968c1fa7f66d6d933780652`). Metrics: absolute relative pressure error median and P90, signed relative excess $s_i = (p_\text{printed} - p_\text{model}) / p_\text{model}$ quantiles, share of under-predicted rows ($s_i > 0$), one-sided source-grouped 90 % conformal upper bound (`table`), leave-one-source-out coverage, and empirical one-sided upper coverage $\Pr(s_i \le b)$ of candidate floors.
2. **Synthetic powder-fit worlds (before vs after)**: the four truth worlds of [extrapolation margin](interior-powder-fit-extrapolation-margin.md) (`exact`, `inputs`, `structure-mild`, `structure`), 40 replicates per world, 5 charges from 2.2 to 2.6 g, both velocity-only ladders (4 m/s noise) and ladders with one pressure row at the middle charge (5 % sigma). Each replicate runs `fitPowder`, `powderPressureRange`, and `powderConfidence` before the change (input spread alone) and after the change (default `heldOutPressureP90 = 1.184` floor from the salted held-out validation run above).
3. **Synthetic 12-source CLI evaluation**: 95 validation rows across 12 synthetic source tables of unequal size (3 to 20 rows per table) with source-level bias $\mathcal{N}(0.05, 0.12^2)$ and row noise $\mathcal{N}(0, 0.04^2)$ in signed relative excess, plus 5 training rows with zero pressure residual to verify that in-sample training rows do not enter the validation conformal bound. Scored with `verify` on the `validation` split.

Accept rule: no fitted ladder may read tighter than the held-out peak-pressure error allows, empirical one-sided upper coverage on held-out validation rows must stay at or above 90 %, and the CLI conformal estimator must calibrate strictly on held-out rows with equal weight per source and leave-one-source-out coverage verification.

## Formulas

### Effective pressure width for the confidence label

Let $h_\text{input}$ be the largest relative half-width across the fixed-input shifts of `powderPressureRange` ([powder fit](../models/interior-powder-fit.md#pressure-range-from-the-fixed-inputs)), and let $h_\text{model} \ge 0$ be the held-out peak-pressure error bound (`modelError.bound`, defaulting to `heldOutPressureP90 = 1.184` until a calibrated conformal bound is supplied):

$$
h = \max\bigl(h_\text{input},\; h_\text{model}\bigr)
$$

The label classifies $h$ with the existing thresholds (`tight` up to 10 %, `moderate` up to 25 %, `loose` above 25 %). When $h_\text{model} > h_\text{input}$, `powderConfidence` adds the reason `held-out-pressure-error`.

### One-sided group-wise conformal upper bound

For each used held-out row $i$ carrying a printed peak pressure $p_{\text{printed},i}$ in bar and a positive model peak $p_{\text{model},i} > 0$, define the signed relative excess (positive when the model under-predicts peak pressure):

$$
s_i = \frac{p_{\text{printed},i} - p_{\text{model},i}}{p_{\text{model},i}}
$$

Group the scores by source table (`table`, or `unstated` without one) into $G$ non-empty groups $S_1, \dots, S_G$ with empirical CDFs $\hat F_g(t) = |S_g|^{-1} \sum_{s \in S_g} \mathbf{1}(s \le t)$. At nominal one-sided coverage level $1 - \alpha \in (0, 1)$ (default $0.9$), requiring $G \ge G_{\min} = \min\{g \in \mathbb{Z}_{\ge 1} : g / (g + 1) \ge 1 - \alpha\}$ ($G \ge 9$ for $0.9$), define:

$$
q_{1-\alpha} = \inf\left\{t \in \mathbb{R} : \frac{1}{G+1}\sum_{g=1}^{G} \hat F_g(t) \ge 1 - \alpha\right\}, \qquad
b = \max(0,\; q_{1-\alpha})
$$

This pooled-CDF formulation relates to the two-layer hierarchical conformal methods of [Dunn 2023](../bibliography.md#dunn-2023) (whose pooled-CDF estimator uses denominator $1/G$ with asymptotic guarantees) and [Lee 2023](../bibliography.md#lee-2023) (finite-sample hierarchical conformal inference). With denominator $G + 1$, the bound satisfies exact finite-sample group-exchangeable coverage $\mathbb{E}[\hat F_{G+1}(q_{1-\alpha})] \ge 1 - \alpha$: let $q^*$ be the smallest $t$ such that $(G+1)^{-1} \sum_{g=1}^{G+1} \hat F_g(t) \ge 1 - \alpha$ over the exchangeable groups $S_1, \dots, S_{G+1}$. Because $\hat F_{G+1}(t) \ge 0$, any $t$ satisfying $(G+1)^{-1} \sum_{g=1}^{G} \hat F_g(t) \ge 1 - \alpha$ also satisfies $(G+1)^{-1} \sum_{g=1}^{G+1} \hat F_g(t) \ge 1 - \alpha$, hence $q_{1-\alpha} \ge q^*$ almost surely. By symmetry of the $G + 1$ exchangeable groups, $q^*$ is permutation-invariant, so $\mathbb{E}[\hat F_{G+1}(q_{1-\alpha})] \ge \mathbb{E}[\hat F_{G+1}(q^*)] = (G+1)^{-1} \sum_{g=1}^{G+1} \mathbb{E}[\hat F_g(q^*)] \ge 1 - \alpha$. Clamping $b = \max(0, q_{1-\alpha})$ only widens the upper bound when $q_{1-\alpha} < 0$.

At the minimum group count $G = G_{\min}$ when $G / (G + 1) = 1 - \alpha$ (equivalently $1 / \alpha \in \mathbb{Z}$, as at $1 - \alpha = 0.9$ with $G_{\min} = 9$), $(1 - \alpha)(G + 1) = G$, so $\sum_{g=1}^{G} \hat F_g(t) \ge G$ requires $\hat F_g(t) = 1$ for every group and collapses $q_{1-\alpha}$ to the global sample maximum across all calibration rows. Leave-one-source-out coverage scoring needs at least $G_{\min} + 1 = 10$ groups at 90 %.

## Numbers

### Real held-out load rows (`splitSalt: 2026-11-12`, measured case capacities)

Headline aggregates from `verify` (only groups with at least 5 cartridges and multiple source tables are listed):

| Run                                     | Cartridges | Source tables | Pressure rows | Abs error med / P90 | Signed excess med / P90 | Under-predicted ($s > 0$) | Conformal 90 % bound (`table`) | LOSO coverage |
| --------------------------------------- | ---------: | ------------: | ------------: | ------------------: | ----------------------: | ------------------------: | -----------------------------: | ------------: |
| Validation (`--params fit-on-training`) |          5 |             7 |         1,120 |    32.0 % / 118.4 % |       -14.1 % / +48.8 % |                    34.8 % |          none ($7 < 9$ groups) |          none |
| Five-fold CV (`--folds`, all)           |         18 |             9 |         5,756 |     23.7 % / 95.5 % |       -11.4 % / +37.9 % |                    34.3 % |      +189.1 % ($9 = G_{\min}$) |          none |
| Five-fold CV (`--folds`, handgun)       |          9 |             7 |         3,665 |    32.0 % / 122.6 % |       -15.5 % / +48.5 % |                    33.9 % |                            n/a |           n/a |
| Five-fold CV (`--folds`, rifle)         |         11 |             8 |         2,091 |     15.4 % / 43.5 % |        -7.9 % / +21.9 % |                    35.0 % |                            n/a |           n/a |

Empirical one-sided upper coverage $\Pr(p_\text{printed} \le p_\text{model}(1 + b))$ on those held-out rows:

| Floor / threshold $b$                         | Validation rows ($n = 1{,}120$) | Validation tables (unweighted, $G = 7$) | Five-fold rows ($n = 5{,}756$) | Five-fold cartridges (unweighted, $18$) |
| --------------------------------------------- | ------------------------------: | --------------------------------------: | -----------------------------: | --------------------------------------: |
| 10.0 % (previous `tight` ceiling)             |                          72.3 % |                                  85.2 % |                         76.0 % |                                  76.9 % |
| 25.0 % (previous `moderate` ceiling)          |                          82.1 % |                                  91.4 % |                         85.9 % |                                  87.1 % |
| 38.1 % (earlier unsalted `records` P90)       |                          86.3 % |                                  93.8 % |                         90.1 % |                                  90.9 % |
| 48.8 % (validation signed excess P90)         |                          90.0 % |                                  95.5 % |                         92.9 % |                                  93.4 % |
| 118.4 % (validation abs P90, adopted default) |                          98.1 % |                                  99.0 % |                         98.7 % |                                  99.0 % |

Two findings steer the default choice:

- **The earlier unsalted 38.1 % P90 under-covers the salted validation split** (86.3 % row coverage overall, and 86.8 % on out-of-fold handgun rows). The adopted salted validation pressure P90 of 118.4 % raises one-sided coverage to 98.1 % on validation and 98.7 % across the five-fold split.
- **Source-table count is the binding limit for 90 % conformal calibration.** On measured capacities, the validation split has 7 pressure-printing source tables (below $G_{\min} = 9$). Even pooling training and validation under `--folds` reaches only $G = 9$, where the finite-sample 90 % bound degenerates to the global sample maximum (+189.1 %) and cannot score leave-one-source-out coverage ($G < 10$). In `verify`, estimated-capacity rows stay out of the used set and conformal calibration (`estimatedCapacity` is reported separately); even across all 5,829 validation pressure rows in bar (34 cartridges, including cartridges without measured case capacity), only 9 source tables appear. As a sensitivity check on `--folds`, grouping by cartridge instead of source table ($G = 18$ cartridges) gives a 90 % conformal upper bound of +60.0 % with leave-one-cartridge-out coverage of 94.3 % over rows and 94.5 % unweighted over cartridges; cartridge grouping does not remove shared-source correlation, so source-table grouping stays the CLI default.

### Synthetic powder-fit ladders (40 replicates, 5 charges 2.2 to 2.6 g)

Velocity-only ladder, before vs after:

| World          | Labels before (`tight/mod/loose`) | Labels after (`tight/mod/loose`) | Input $h$ med | Effective $h$ before / after | Signed excess med / P90 | Upper coverage before / after |
| -------------- | --------------------------------- | -------------------------------- | ------------: | ---------------------------: | ----------------------: | ----------------------------: |
| exact          | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.5 % |              5.5 % / 118.4 % |          -0.2 % / 0.3 % |             100.0 % / 100.0 % |
| inputs         | 38 / 2 / 0                        | 0 / 0 / 40                       |         5.5 % |              5.5 % / 118.4 % |          -0.4 % / 3.5 % |              98.5 % / 100.0 % |
| structure-mild | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.5 % |              5.5 % / 118.4 % |           2.7 % / 3.4 % |             100.0 % / 100.0 % |
| structure      | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.4 % |              5.4 % / 118.4 % |           5.7 % / 6.5 % |              36.0 % / 100.0 % |

Ladder with one measured pressure row (5 % sigma at middle charge), before vs after:

| World          | Labels before (`tight/mod/loose`) | Labels after (`tight/mod/loose`) | Input $h$ med | Effective $h$ before / after | Signed excess med / P90 | Upper coverage before / after |
| -------------- | --------------------------------- | -------------------------------- | ------------: | ---------------------------: | ----------------------: | ----------------------------: |
| exact          | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.5 % |              5.5 % / 118.4 % |          -0.2 % / 0.6 % |             100.0 % / 100.0 % |
| inputs         | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.6 % |              5.6 % / 118.4 % |          -1.2 % / 3.2 % |             100.0 % / 100.0 % |
| structure-mild | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.4 % |              5.4 % / 118.4 % |           2.5 % / 3.3 % |             100.0 % / 100.0 % |
| structure      | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.4 % |              5.4 % / 118.4 % |           5.6 % / 6.2 % |              38.5 % / 100.0 % |

### Synthetic 12-source CLI evaluation (`verify --split validation`)

Over 95 synthetic validation rows across 12 source tables (3 to 20 rows per source) plus 5 zero-residual training rows:

| Metric                               |           Value |
| ------------------------------------ | --------------: |
| Absolute pressure error median / P90 | 13.4 % / 29.6 % |
| Conformal 90 % upper bound (`table`) |         +30.3 % |
| Under-predicted rows ($s_i > 0$)     |          56.8 % |
| Leave-one-source-out row coverage    |          93.7 % |
| Leave-one-source-out group coverage  |          91.7 % |

## Result

Improved. Adopted the real held-out salted validation peak-pressure P90 (118.4 %, `held-out-p90`) as the default floor in `powderConfidence` because the salted validation split carries only 7 pressure-printing source tables (below the 9 required for a 90 % source-grouped conformal bound) and five-fold cross-validation reaches only the degenerate 9-group boundary (+189.1 %, no leave-one-source-out coverage check). Implemented the finite-sample group-wise conformal upper bound in `@rangefoundry/statistics` and CLI `verify` (with held-out calibration and leave-one-source-out coverage), persisted optional `pressureModelError` in `userPowderFit`, and displayed the pressure label together with its included model error (or lack of one for legacy saved fits) on the tuning screen and workbench.

## Data basis

Measured: held-out published load rows that are not in the repository, evaluated locally under the salted split rule `2026-11-12` (`--params fit-on-training` on `validation` and `--folds` on `training+validation`; sealed test split never read), plus synthetic M3 ladders and a synthetic 12-source CLI dataset. Under the salted split rule, `--params fit-on-training` is held out for the burn coefficients its fit sets; record energies, friction constants, and the start-pressure rule remain from the earlier rule's training rows ([validation page](../models/validation.md#split)).

## Where in the app

- `packages/statistics/src/conformal.ts`: `conformalMinGroups`, `conformalUpperBound`.
- `packages/ballistics/src/interior/fit-confidence.ts`: `powderConfidence`, `powderConfidenceRules`, `PressureModelError`, `PressureModelErrorBasis`.
- `packages/schema/src/user-data.ts`: `userPowderFit` (`pressureModelError`).
- `apps/cli/src/metrics.ts`, `apps/cli/src/commands.ts`, `apps/cli/src/report.ts`, `apps/cli/src/result.ts`: held-out `pressureBoundOf`, leave-one-source-out coverage, CLI table and JSON output.
- `apps/web/src/lib/powder-confidence-text.ts`, `apps/web/src/lib/powder-save.ts`, `apps/web/src/lib/powder-record.ts`, `apps/web/src/components/powder-tune.tsx`, `apps/web/src/components/workbench-outcome.ts`, `apps/web/src/components/use-workbench-load.ts`, `apps/web/src/components/workbench-inputs.tsx`, `apps/web/src/components/workbench-readouts.tsx`, `apps/web/src/components/workbench-range.tsx`, `apps/web/src/components/workbench.tsx`: tuning screen and workbench display.
- Model pages: [powder fit](../models/interior-powder-fit.md#confidence-label), [validation](../models/validation.md#metrics).

## Confidence

High on the conservative default floor behavior and the exact finite-sample group-exchangeable conformal estimator; medium on the 118.4 % validation P90 figure because measured case capacities cover 5 cartridges on the validation split (18 across training and validation, where five-fold pressure P90 is 95.5 % with bootstrap standard error 16.7 percentage points); low on adopting a source-grouped 90 % conformal upper bound until at least 10 independent pressure-printing source tables are present in held-out rows.
