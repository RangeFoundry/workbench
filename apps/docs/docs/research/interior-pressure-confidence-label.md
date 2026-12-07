---

title: Pressure confidence label and conformal upper bound
description: "Result: improved (conservative 38.1 % held-out pressure P90 floor adopted by default, plus group-wise conformal upper bound in the CLI and explicit model-error display in the web UI). Confidence: medium on the safety floor and estimator, low on the final calibrated bound until run on held-out salted validation rows."
---

# Pressure confidence label and conformal upper bound

## Question

[Powder fit](../models/interior-powder-fit.md#confidence-label) and [Model validation](../models/validation.md): how do we stop the peak-pressure confidence label (`tight`, `moderate`, `loose`) from reading narrower than the model's held-out peak-pressure error, and how should the CLI calibrate a one-sided peak-pressure upper bound across source tables?

## Method

Two evaluations were run, because the real published load rows for the salted validation split are not present on this machine (`BALLISTICS_ROWS`, `BALLISTICS_RECORDS`, and `VALIDATION_ROWS` are unset and `packages/catalog/records/loads/` contains only `.gitkeep`):

1. **Synthetic powder-fit worlds (before vs after)**: the four truth worlds of [extrapolation margin](interior-powder-fit-extrapolation-margin.md) (`exact`, `inputs`, `structure-mild`, `structure`), 40 replicates per world, 5 charges from 2.2 to 2.6 g, both velocity-only ladders (4 m/s noise) and ladders with one pressure row at the middle charge (5 % sigma). Each replicate runs `fitPowder`, `powderPressureRange`, and `powderConfidence` before the change (input spread alone) and after the change (default `heldOutPressureP90 = 0.381` floor from [validation.md](../models/validation.md#results), 4,060 rows, earlier split rule). Metrics: label counts (`tight`, `moderate`, `loose`), median input relative half-width, median effective relative half-width, median and P90 signed relative excess $(p_\text{true} - \hat p) / \hat p$, and one-sided upper coverage $\Pr(p_\text{true} \le \hat p(1 + h))$.
2. **Synthetic 12-source CLI evaluation**: 95 validation rows across 12 synthetic source tables of unequal size (3 to 20 rows per table) with source-level bias $\mathcal{N}(0.05, 0.12^2)$ and row noise $\mathcal{N}(0, 0.04^2)$ in signed relative excess $(p_\text{printed} - p_\text{model}) / p_\text{model}$, plus 5 training rows with zero pressure residual to verify that in-sample training rows do not pull the validation conformal bound downward. Scored with `verify` on the `validation` split.

Accept rule: no fitted ladder may read tighter than the held-out peak-pressure error allows, upper-bound coverage under structural mismatch must not collapse below nominal, and the CLI conformal estimator must calibrate strictly on held-out rows with equal weight per source and leave-one-source-out coverage verification.

## Formulas

### Effective pressure width for the confidence label

Let $h_\text{input}$ be the largest relative half-width across the fixed-input shifts of `powderPressureRange` ([powder fit](../models/interior-powder-fit.md#pressure-range-from-the-fixed-inputs)), and let $h_\text{model} \ge 0$ be the held-out peak-pressure error bound (`modelError.bound`, defaulting to `heldOutPressureP90 = 0.381` until a calibrated conformal bound is supplied):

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

This pooled-CDF formulation relates to the two-layer hierarchical conformal methods of [Dunn 2023](../bibliography.md#dunn-2023) (whose pooled-CDF estimator uses denominator $1/G$ with asymptotic guarantees) and [Lee 2023](../bibliography.md#lee-2023) (finite-sample hierarchical conformal inference). With denominator $G + 1$, the bound satisfies exact finite-sample group-exchangeable coverage $\mathbb{E}[\hat F_{G+1}(q_{1-\alpha})] \ge 1 - \alpha$: let $q^*$ be the smallest $t$ such that $(G+1)^{-1} \sum_{g=1}^{G+1} \hat F_g(t) \ge 1 - \alpha$ over the exchangeable groups $S_1, \dots, S_{G+1}$. Because $\hat F_{G+1}(t) \le 1$, any $t$ satisfying $(G+1)^{-1} \sum_{g=1}^{G} \hat F_g(t) \ge 1 - \alpha$ also satisfies $(G+1)^{-1} \sum_{g=1}^{G+1} \hat F_g(t) \ge 1 - \alpha$, hence $q_{1-\alpha} \ge q^*$ almost surely. By symmetry of the $G + 1$ exchangeable groups, $q^*$ is permutation-invariant, so $\mathbb{E}[\hat F_{G+1}(q_{1-\alpha})] \ge \mathbb{E}[\hat F_{G+1}(q^*)] = (G+1)^{-1} \sum_{g=1}^{G+1} \mathbb{E}[\hat F_g(q^*)] \ge 1 - \alpha$. Clamping $b = \max(0, q_{1-\alpha})$ only widens the upper bound when $q_{1-\alpha} < 0$.

## Numbers

### Synthetic powder-fit ladders (40 replicates, 5 charges 2.2 to 2.6 g)

Velocity-only ladder, before vs after:

| World          | Labels before (`tight/mod/loose`) | Labels after (`tight/mod/loose`) | Input $h$ med | Effective $h$ before / after | Signed excess med / P90 | Upper coverage before / after |
| -------------- | --------------------------------- | -------------------------------- | ------------: | ---------------------------: | ----------------------: | ----------------------------: |
| exact          | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.5 % |               5.5 % / 38.1 % |          -0.2 % / 0.3 % |             100.0 % / 100.0 % |
| inputs         | 38 / 2 / 0                        | 0 / 0 / 40                       |         5.5 % |               5.5 % / 38.1 % |          -0.4 % / 3.5 % |              98.5 % / 100.0 % |
| structure-mild | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.5 % |               5.5 % / 38.1 % |           2.7 % / 3.4 % |             100.0 % / 100.0 % |
| structure      | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.4 % |               5.4 % / 38.1 % |           5.7 % / 6.5 % |              36.0 % / 100.0 % |

Ladder with one measured pressure row (5 % sigma at middle charge), before vs after:

| World          | Labels before (`tight/mod/loose`) | Labels after (`tight/mod/loose`) | Input $h$ med | Effective $h$ before / after | Signed excess med / P90 | Upper coverage before / after |
| -------------- | --------------------------------- | -------------------------------- | ------------: | ---------------------------: | ----------------------: | ----------------------------: |
| exact          | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.5 % |               5.5 % / 38.1 % |          -0.2 % / 0.6 % |             100.0 % / 100.0 % |
| inputs         | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.6 % |               5.6 % / 38.1 % |          -1.2 % / 3.2 % |             100.0 % / 100.0 % |
| structure-mild | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.4 % |               5.4 % / 38.1 % |           2.5 % / 3.3 % |             100.0 % / 100.0 % |
| structure      | 40 / 0 / 0                        | 0 / 0 / 40                       |         5.4 % |               5.4 % / 38.1 % |           5.6 % / 6.2 % |              38.5 % / 100.0 % |

### Synthetic 12-source CLI evaluation (`verify --split validation`)

Over 95 synthetic validation rows across 12 source tables (3 to 20 rows per source) plus 5 zero-residual training rows:

| Metric                               |           Value |
| ------------------------------------ | --------------: |
| Absolute pressure error median / P90 | 13.4 % / 29.6 % |
| Conformal 90 % upper bound (`table`) |         +30.3 % |
| Under-predicted rows ($s_i > 0$)     |          56.8 % |
| Leave-one-source-out row coverage    |          93.7 % |
| Leave-one-source-out group coverage  |          91.7 % |

Documented real-data reference (not rerun here because real rows are absent on this machine): 38.1 % P90 absolute pressure error over 4,060 rows on the earlier unsalted validation split ([validation.md](../models/validation.md#results)).

## Result

Improved. Adopted the held-out peak-pressure P90 (38.1 %, `held-out-p90`) as the default floor in `powderConfidence`, implemented the finite-sample group-wise conformal upper bound in `@rangefoundry/statistics` and CLI `verify` (with held-out calibration and leave-one-source-out coverage), persisted optional `pressureModelError` in `userPowderFit`, and displayed the pressure label together with its included model error (or lack of one for legacy saved fits) on the tuning screen and workbench. Real salted validation calibration was not run because real load rows are not on this machine.

## Data basis

Analytic: synthetic ladders from the M3 interior model and a synthetic 12-source CLI dataset, combined with the documented 4,060-row unsalted validation P90 from [validation.md](../models/validation.md#results). No real load rows were read, and the sealed test split was never touched.

## Where in the app

- `packages/statistics/src/conformal.ts`: `conformalMinGroups`, `conformalUpperBound`.
- `packages/ballistics/src/interior/fit-confidence.ts`: `powderConfidence`, `powderConfidenceRules`, `PressureModelError`, `PressureModelErrorBasis`.
- `packages/schema/src/user-data.ts`: `userPowderFit` (`pressureModelError`).
- `apps/cli/src/metrics.ts`, `apps/cli/src/commands.ts`, `apps/cli/src/report.ts`, `apps/cli/src/result.ts`: held-out `pressureBoundOf`, leave-one-source-out coverage, CLI table and JSON output.
- `apps/web/src/lib/powder-confidence-text.ts`, `apps/web/src/lib/powder-save.ts`, `apps/web/src/lib/powder-record.ts`, `apps/web/src/components/powder-tune.tsx`, `apps/web/src/components/workbench-outcome.ts`, `apps/web/src/components/use-workbench-load.ts`, `apps/web/src/components/workbench-inputs.tsx`, `apps/web/src/components/workbench-readouts.tsx`, `apps/web/src/components/workbench-range.tsx`, `apps/web/src/components/workbench.tsx`: tuning screen and workbench display.
- Model pages: [powder fit](../models/interior-powder-fit.md#confidence-label), [validation](../models/validation.md#metrics).

## Confidence

Medium: high on the conservative default floor behavior and the exact finite-sample group-exchangeable conformal implementation, and low on the final calibrated bound value until `verify --params fit-on-training --split validation` (or `verify --folds`) is run on the real load rows under the salted split rule.
