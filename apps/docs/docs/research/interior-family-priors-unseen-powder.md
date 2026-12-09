---

title: Family priors for a powder without a fit
description: Whether family priors with partial pooling and the makers' burn-rate order predict a powder without a fit better than the family median, measured by leaving one powder out, and the pressure widening of such a powder.
---

# Family priors for a powder without a fit

## Question

[M3 interior model](../models/interior-m3.md) with the [powder fit](../models/interior-powder-fit.md): does an estimate of a powder's fitted fields from family priors with partial pooling and the makers' burn-rate order predict its velocity and peak pressure better than the median of its family, when none of its own rows are used, and by how much must its pressure range widen?

## Method

The [validation protocol](../models/validation.md): rows split by `splitOf` of the [command line](../cli.md#split), the test split not run. The burn coefficient of each powder is fitted on its training rows as `fit` does by default (velocity sigma 0.03), each powder on its own rows, so no fitted value holds another powder's rows. The run is held out for the burn coefficient only: the energies are those of the records, fitted on the training rows of the split rule without a salt, which hold cartridges of today's validation split ([Split](../models/validation.md#split)). A fit of the energies is no remedy here, as the family energy prior pools the rows of a whole family, the predicted powder's included.

Each powder with interior parameters and rows in a split is left out in turn and predicted from the fitted values of the other powders, with its own fixed inputs (gamma, covolume, density, form function, resistance):

- Before: the family median of `unseenPowder`, each field of `interior.fitted` the median over the other powders of its family, else over all.
- After: the family priors below.

Training rows first, then validation rows. A row counts only where both estimates give a result; rows one estimate alone refuses are counted apart. Errors as on the validation page, per source class. Pressure rows are those that print a peak pressure in bar.

The pressure widening is the P90 of the after estimate's pressure error on the training rows, all rows the after estimate gives a result for (also those the family median refuses). The validation rows test it: the share of them whose printed pressure lies in the widened range, once per split.

Accept rule, fixed before any result: on the validation split, for both `maker-tested` and `independent`, the after median velocity error is at least 0.1 percentage points below the before one and the after P90 is not above it. A class without numbers leaves the rule undecided. Pressure is reported and does not decide.

A group statistic stands on 5 rows at least; a smaller group prints its row counts only. The script prints no row, powder, cartridge, source or table name. A median or P90 of a class cannot be derived from those of the others. The coverage is a share, which could be, so it is printed per split only, not per class.

Command, from the repository root after `pnpm run build`:

```sh
node apps/cli/scripts/unseen-priors.mts --rows <rows.csv|folder> [--records <dir>]...
```

## Formulas

For each fitted field $x$ on its pooling scale ($\ln B$ of the vivacity, $\ln((\gamma - 1) E)$ of the energy turned back with the powder's own $\gamma$, $a$ of the form function as it is), over the other powders $q$:

- Partial pooling: of values $y$, $\text{pool}_F(y) = (n_F\, \tilde y_F + k\, \tilde y) / (n_F + k)$ with $k = 5$ powders, $\tilde y_F$ the median over the $n_F$ other powders of family $F$ and $\tilde y$ over all of them. A family that names neither base nor grain form takes $\tilde y$.
- Family: base and grain form of the record. A missing base comes from the composition of the safety data sheet: nitroglycerin (CAS 55-63-0) listed is double base, nitrocellulose (CAS 9004-70-0) without it single base. A missing grain form is extruded for a perforated kernel.
- Chart value $v(P)$ of the vivacity: on each maker's chart the powder is on, the median of the other powders' $x$ at its own position, else interpolated linearly between the medians at the nearest positions below and above it, else the median at the one side; the median over the charts. A chart orders powders of all families together.
- Family offset: what grain form and base add at one chart place, $d_q = x_q - v(q)$ for each other powder $q$ with a chart value (from the powders other than $q$ and $P$), pooled as $\text{pool}_F(d)$.
- Estimate: $\hat x = v(P) + \text{pool}_F(d)$, or $v(P)$ where no other powder has a chart value; the energy, $a$, and a vivacity on no chart with another powder take $\hat x = \text{pool}_F(x)$, its family's median pulled toward that of all. Burn-rate charts order the burn rate, not the energy: on the 223 catalogue records with interior parameters, each left out and estimated from the others, the chart raised the P90 of $|\ln \hat E / E|$ from 0.30 to 0.36, so the energy takes no chart value. On the same records the vivacity's median $|\ln \hat B / B|$ fell from 0.40 (family median) to 0.18 and its P90 from 1.51 to 0.75. These are record values, not load rows; the record energies hold rows of today's validation cartridges (Method), so this choice is not blind to the validation split.

Widened range of a peak $p$ with the measured error $e$ (the relative error $|p_\text{model} - p_\text{printed}| / p_\text{printed}$): $[p / (1 + e),\ p / (1 - e)]$, unbounded above from $e = 1$. A printed pressure lies inside exactly when its error is at most $e$, and the range never narrows.

## Numbers

Pending: the owner runs the command on the load rows that are not in the repository. The earlier family median result (median 15.7 %, P90 61.7 % velocity error, [research entry](interior-exponent-per-family-unseen-powder.md)) was a run under the split rule without a salt and with the record values; the before line of this command fits on the salted training split, so it need not reproduce it.

## Result

No change yet: no command calls the priors, and the app still refuses a powder without interior parameters. The numbers decide adoption.

## Data basis

Measured: load rows that are not in the repository, aggregates only, once the owner's run is in.

## Where in the app

- `apps/cli/src/family-priors.ts`, `familyPriorPowder` and `widenedRange`.
- `apps/cli/scripts/unseen-priors.mts`, the measurement.
- `apps/cli/src/unseen.ts`, `unseenPowder`, the family median it is compared with.
- `packages/ballistics/src/interior/record-load.ts`, which refuses a powder without interior parameters.

## Confidence

Low: no number yet. Bulk density and kernel dimensions are not used: every fitted catalogue powder that has one is also on a burn-rate chart, and no fitted powder without a chart has one.
