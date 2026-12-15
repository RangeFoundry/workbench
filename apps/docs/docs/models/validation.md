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

The salt dates from 2026-11-12. The rule before it had none, and its test split was read for eight model versions, so it is spent and every cartridge was assigned again ([research entry](../research/validation-split-salt.md)). A result of the earlier rule is not compared with one of this rule. The powder records, the friction constants and the start-pressure rule were fitted on the earlier rule's training rows, which hold cartridges of this rule's validation and test splits, and the records still hold those values. `refit` fits the friction constants, the start pressures and the powders on this rule's training rows without changing a record ([command line](../cli.md#refit)). So under this rule only a run with `--params fit-on-training` or with `--fit` of a refit is held out, and only for the values its fit sets.

On `--split validation` only (never on the training split or the sealed test split), `verify` also reports two held-out stress splits:

- **Leave-one-source-out**: each distinct source table (`table` label) present in the validation split is held out in turn. Its validation rows are scored against training rows of other stated sources only (and refitted on those training rows under `--params fit-on-training`), then pooled across sources without printing any source name.
- **Blocked extrapolation splits**: for each of three axes, the 10th and 90th percentiles are taken over the used training and validation rows (never the test split). The three axes are charge ratio ($m_c / m_p$, charge mass over bullet mass), barrel length (mm) and bore diameter (chamber land diameter $F$, mm). Each tail holds out the bottom 10 % or top 10 % from the training rows (both interval calibration and `--params fit-on-training` refitting) and scores the validation rows in that tail.

### Powder split

A term shared by the powders of one cartridge, such as a factor per cartridge, has no value for a cartridge the fit never read, so the cartridge split alone cannot score it. The powder split is a second protocol, crossed with the cartridge split. The first byte of the SHA-256 of the UTF-8 text `<salt>:<lower-case powder id>`, with the salt `2026-12-10`, assigns every powder to a half, and a row has the half of its powder.

| Half | First byte | Use                                                   |
| ---- | ---------- | ----------------------------------------------------- |
| Fit  | 0 to 127   | Fitting a term per cartridge on that cartridge's rows |
| Held | 128 to 255 | Scoring it, on the rows of the split of the run       |

The burn coefficients are fitted on the training split of both halves, as without the powder split. A term per cartridge is fitted on the rows of the `fit` half of the cartridges it is scored on. The scored rows are those of the `held` half in the split of the run, so neither fit reads a scored row. `verify --powder-split` scores only those rows: every metric of the result, the held-out stress splits above included, holds the `held` half only, and the interval half width stays that of all training rows. `compare` refuses a powder split result as its baseline. The [burn factor per cartridge](../research/interior-burn-factor-per-cartridge.md) is the first term scored this way.

### Velocity residual check

The check asks whether part of the velocity error is predictable from inputs the model already has. Its settings are fixed before any run on measured rows.

- Target: $\ln(v_\text{printed} / v_\text{model})$ of each used row. A validation row takes the burn coefficients fitted to all training rows, as `--params fit-on-training` fits them (velocity sigma 0.03). A training row takes those fitted to the training rows of the other four of five cartridge folds, dealt by the rule of `--folds` over the training cartridges only, so the learner sees residuals of rows the physics fit did not see, as on the validation rows.
- Covariates: charge ratio ($m_c / m_p$), loading density (charge mass over the volume behind the seated bullet, kg/m³), expansion ratio (that volume plus bore area times bullet travel, over that volume), barrel length (mm), sectional density (bullet mass over the square of the bore diameter, kg/m²) and the powder family.
- Learner: gradient boosting of regression trees on the squared error, 200 rounds, depth 3, learning rate 0.05, at least 20 rows per leaf, 32 quantile bins per covariate. Control: a constant, the mean target of the same training rows.
- Leave-one-source-out of the correction: the folds of the leave-one-source-out above, with the learner and the control fitted on the training rows of the other stated sources. The burn coefficients are not refitted per source: the held-out source's training rows take part in the physics fit behind both the scored rows and the learner's targets, and a powder only that source names is still scored. So the model's errors differ from the leave-one-source-out line of `verify`.
- Cartridges held out: the learner and the control fitted on all training rows and scored on the validation rows, whose cartridges are never in the training split.
- Result: per held-out scheme, overall and per source class, the median, the P90 and the velocity charge elasticity ratio of the model, of the control and of the boosted correction $v_\text{model} \exp(\hat g)$. `beatsPhysics` and `beatsConstant` tell whether the boosted correction meets the adoption rule of [Decisions](#decisions) against the model and against the control: median at least 0.1 percentage points lower, P90 not higher, elasticity ratio not more than 0.05 further from 1 (not applied where either has no ratio). A residual counts as predictable from the covariates only where `beatsPhysics` and `beatsConstant` both hold on `maker-tested` and `independent`, under both held-out schemes. A group with fewer than 5 used rows is not printed. The output names no row, source or cartridge, but the row count of a group left out can be derived from the others, so its composition is reviewed before publishing ([Decisions](#decisions)).
- Pressure: the check reads velocity only and corrects no pressure.

```sh
pnpm run build
node apps/cli/scripts/velocity-residual.mts --rows <rows> --records <records>
```

The run fits the burn coefficients six times (five training folds and all training rows).

### Noise floor

The floor measures how far the printed velocities of one load differ between sources, a between-source difference that sets the scale of disagreement in the printed data.

- Rows: the training split only. A load is the cartridge, bullet (of a stand-in bullet also its printed text), powder, charge to 0.01 g, barrel, COAL and temperature as printed. A velocity printed at a distance is corrected to the muzzle as for the metrics; a row that cannot be corrected, and a row without a source (`table` label), is counted and left out.
- Per load and source, the mean velocity of its rows; a source has the class of its first row. For each pair of sources of one load, the relative difference $|v_a - v_b| / ((v_a + v_b) / 2)$.
- Result: over all pairs and per source class pair, the loads, the pairs, the median and the P90. A group with fewer than 5 pairs is not printed. The output names no row, source or cartridge; the composition of a group is reviewed before publishing ([Decisions](#decisions)).

```sh
pnpm run build
node apps/cli/scripts/noise-floor.mts --rows <rows> --records <records>
```

### Measured outside check

The check scores the model on loads measured outside the maker tables: the 29 loads of ChamberSim Reloaded's `data/measurements/` (CC BY-SA 4.0, `apps/cli/validation/chambersim-measured/`), from the Beschussamt München, the DEVA test lab, a national proof house and that project's chronograph; 12 have a peak pressure. No fit reads them.

- Rows: every load, all three splits, since the loads are outside the split's rows. `map.json` names the catalog cartridge and powder of each; a name it does not map is counted as unknown.
- Each load gets a stand-in bullet record with the printed diameter, mass and length, a boat tail where the file says so, and a monolithic structure for the copper and brass bullet lines it names, else cup and core. A cartridge whose catalog record has no capacity takes ChamberSim Reloaded's case volume `V` from `map.json`.
- Velocities are compared as printed; the Beschussamt load was measured at 2.5 m, which a stand-in without drag cannot correct. Pressures are taken as transducer pressures. The proof house's `case_scale` of 1.0054 is not applied: its load runs on the catalog capacity.
- Result: overall and per powder, the rows used and refused by reason, and the median and P90 of the absolute error with the mean signed error as bias, in percent, for velocity and pressure. It names no load. A record or stand-in the loader rejects stops the check.

```sh
pnpm run build
node apps/cli/scripts/measured-check.mts [--records <records>]
```

### Variant harness

The harness scores variants of one part of the interior model under one protocol, and keeps a search log of every variant it ran.

- A variant is a module that exports `variant`: the part it replaces, its fixed parameters, the model the powder fit runs, a free run laid over each load where it has one, and where it has its own fitted terms a `fit` of them after the powder fit. The modules of `apps/cli/scripts/variants` are the three [free runs](../research/interior-free-run-variants.md) of `apps/cli/src/free-run.ts`, each laid over the load of every row, and a factor per cartridge on the burn coefficient: the factor of the [burn factor entry](../research/interior-burn-factor-per-cartridge.md) for cartridges with at least 30 used rows, its log shrunk toward 0 by $n / (n + 30)$. The baseline is `m3` as `verify` runs it, with the engraving ramp where the record law starts it.
- Search: the training split only. Each source (`table` label; the rows without one form one source) is held out in turn, and the burn coefficients (velocity sigma 0.03) and the variant's own terms are fitted to the training rows of the other sources. Each variant runs on its own worker thread.
- Physical checks on every scored run: the energy terms add up to $m_c Q z$ and the translation energy is $m_p v^2 / 2$, no curve point has a negative pressure, and no ladder (one cartridge, bullet, powder, source, barrel, COAL and temperature) has a model velocity that falls from a charge to a larger one. Each used scored row also runs at 1.02 times its charge, a probe that must not give a velocity below the row's own. A variant is dropped where it fails the energy or the pressure check on more runs than the baseline, has a falling step the baseline does not have on the same rows, has a probe whose velocity falls, or refuses a probe the baseline runs. The energy terms of core add up by construction, so this check finds a module that changes results after the run.
- Kept: the adoption rule of [Decisions](#decisions) against the baseline on the rows both used, median and P90 on `maker-tested` and on `independent`, the elasticity ratio on all rows, the pressure median and P90 of all rows not above the baseline's, and the one-sided 90 % [pressure bound](#metrics) of all rows not above the baseline's, where both sides have one ([Decisions](#decisions)). A variant that alone refuses a row the baseline runs is dropped. In the search a class with fewer than 5 such rows is noted as not judged, and at least one class must be judged.
- Validation: a variant its last search kept, where no later search of a module of the same name failed before it loaded, is accepted or rejected on the validation split at most once per variant id, the SHA-256 of the core model's files, the module and what it imports, and its parameters. The log marks the step as started once the rows and records load and before a validation row is run, so a second run of the same id is refused even after a crash. A module that changed while it ran fails. Both classes must be judged, and the held-out pressure P90 of all rows (5 or more pressure rows) must stay within the held-out pressure error of the [confidence label](interior-powder-fit.md#confidence-label), plus 0.05 percentage points for its rounding; the log gives the same for the baseline. A term per cartridge runs on the [powder split](#powder-split): its own terms are fitted on the validation rows of the `fit` half, and the variant and the baseline are scored on those of the `held` half.
- The test split is never read.
- Log: per variant its id, module name, part, parameters, outcome (`baseline`, `kept`, `dropped`, `failed`, `started`, `accepted`, `rejected`), the reasons, the median and P90 of velocity and pressure error overall and per class of 5 or more rows, the change against the baseline with the pressure bound of each side, the check counts (`velocityFallsWithCharge` counts falling steps and falling probes) and, for its own terms, the median, least and largest of the numbers each fold's fit gave. A failing module is logged as `moduleError`, under its id where it loaded and under its name where it did not, its message printed to the terminal only; a validation whose `m3` run failed is logged as `baselineError`, and a search whose `m3` run fails writes nothing. A number that stands on fewer than 5 rows is null. The log names no row, source, cartridge or powder.
- The bore-resistance constants and the start-pressure rule are those of the records, fitted on rows of the split rule without a salt ([Split](#split)); the harness reads no `refit` result. So a harness result is held out for the burn coefficients and the variant's own terms only.

```sh
pnpm run build
node apps/cli/scripts/variant-harness.mts --rows <rows> --records <records> --log <search-log.json> apps/cli/scripts/variants/*.mts
node apps/cli/scripts/variant-harness.mts --rows <rows> --records <records> --log <search-log.json> --validate <module>
```

`--threads` sets the worker threads, by default one per core; 0 runs every variant in the main thread.

### Metrics

All errors are absolute relative errors. For the muzzle velocity the error of a row is $|v_\text{model} - v_\text{printed}| / v_\text{printed}$, and the same for the peak pressure of rows that carry one.

- Median and 90th percentile (P90) of the error, over the rows the model gave a result for (`packages/statistics/src/percentile.ts`, `percentile`).
- Rows the model did not run are counted by reason, next to the metrics. A model that refuses rows would otherwise look better.
- Interval coverage: the share of rows whose printed value lies inside the 90 % interval the model states for it, the model velocity times $(1 \pm h)$. The half width $h$ is set per barrel class (handgun under 300 mm, rifle): the 90th percentile of $|v_\text{model} - v_\text{printed}| / v_\text{model}$, the distance the coverage tests, over the training rows of the class. Handgun and rifle rows differ in error and in their share of each split, so on the training rows one half width over both would be too wide for rifle rows and too narrow for handgun rows. The half width is the 90th percentile of the class's training rows, so about 90 % of them lie inside on many rows and fewer on few; on rows outside the training split the coverage can be lower. The half width comes from the training split and is not a prediction interval.
- Probability integral transform (PIT): next to coverage, `verify` prints the share of used rows in each of ten decile bins $[0, 0.1)$ to $[0.9, 1.0]$ under the normal distribution whose central 90 % interval is $v_\text{model}(1 \pm h)$, with $\sigma = v_\text{model} h / z_{0.95}$ ($z_{0.95} \approx 1.645$). A calibrated interval sits near 10 % per bin; heavy outer bins indicate intervals that are too narrow, heavy inner bins intervals that are too wide, and skewed bins directional bias.
- Pressure bound (`--split validation` with `--params fit-on-training` only): over the used rows that print a peak pressure in bar with a model peak above 0, the signed residual $r = p_\text{printed} / p_\text{model} - 1$, so a positive $r$ is a printed pressure above the model's. Each source (`table` label; rows without one form one source) scores the largest $r$ of its rows. Of $n$ source scores, the bound is the $\lceil (n + 1) \cdot 0.9 \rceil$-th smallest, none with fewer than 9 sources. By split conformal prediction, every validation row of a further source, drawn like the sources scored, stays at or below the bound with a probability of at least 90 %. The split is by cartridge, so a scored source can have training rows the fit read, and the bound is not one for a source the fit never saw. It is a bound per source, stricter than one per row; with 9 to 18 sources it is the largest score, one row's residual. It is printed for all rows and per source class, with the rank, the sources and the rows, and no source name. It holds for the values the run's fit sets, under the caveat of [Split](#split).
- Charge elasticity: whether the model follows a charge ladder. A group is the used rows of one cartridge, bullet (of a stand-in bullet also its printed text), powder and source table with at least three distinct charges. Per group, the least-squares slope of $\ln v$ on $\ln m_\text{charge}$ is taken for the model values and for the printed values of the same rows, and the same for the peak pressure over the rows that print one and whose model peak is above 0. The elasticity reported is the median slope over the groups, of the model and of the printed values, with the number of groups. The ratio is the model median over the printed median (a ratio of the two medians, not a median of per-group ratios): 1 means the model's velocity or pressure rises with the charge as the printed rows do, below 1 that it rises less.
- Each metric is reported for all rows of the split, per source class, per powder and per powder family; leave-one-source-out and blocked extrapolation splits report overall and per source class, and `compare` reports changes overall, per source class and per powder family. The three source classes are `maker-tested` (load tables a powder or bullet maker printed; the class does not tell whether a table's loads were pressure-tested), `independent` (independently measured pressure or velocity with its measuring method stated) and `other` (anything else; default when absent). A model change counts as a gain only where it holds on `maker-tested` and `independent`.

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
- Shotshell-only powders: not counted apart in this run. `verify` checks a powder's interior model, not its `scope`, so a shotshell-only powder's rows ran where its record has a model and count as without powder parameters where it has none.
- Families: 514 rows of families with fewer than 5 cartridges or a single source are merged into "other", which is not reported. Per powder lines are not published: a single powder's rows can make the line attributable.
- Inputs the rows do not carry: the bullet is a stand-in per cartridge and bullet mass, with the length from a fit of length over mass and diameter of the bullet records, by construction class (jacketed, monolithic, lead) where the records hold enough bullets of the class ([CLI](../cli.md#published-loads)); a row without a barrel length takes the median printed barrel of its cartridge, else 610 mm (case longer than 33 mm) or 120 mm.
- A powder without rows gets no value, so the leave-one-powder-out line reports no data and the count of powders without a value. A family median estimate of such a powder measured a median velocity error of 15.7 %, a P90 of 61.7 % and 31.9 % coverage, too weak to show ([command line](../cli.md#powder-not-in-the-fitted-set)).
- The validation run took 47 s on a shared 16-core host.

Pressure, rows that carry a printed peak pressure in bar (piezo, transducer, C.I.P. or unstated method; CUP rows have no pressure):

| Group                                        | Rows    | Median pressure error | P90 pressure error |
| -------------------------------------------- | ------- | --------------------- | ------------------ |
| All                                          | 4,060   | 15.0 %                | 38.1 %             |
| Not in the fitted set (leave-one-powder-out) | no data | no data               | no data            |

Not measured: the sealed test split of the salted rule (the earlier rule's test split gave the baseline of median 3.4 %, P90 9.0 % and is spent), by-session checks and a fit of each powder from rows.

### Source, extrapolation and PIT baseline

A local run of `verify --rows <rows> --records <records> --params fit-on-training --split validation` on load rows that are not in the repository, under the salted split rule (`2026-11-12`), model `m3`, model version `946c44029c7d797fae1477ce45a68e67743a4c6ed6317c40bfb986a20a184f4b`. The fit trained 220 powders on the training split (1 unresolved, 2 with no usable training row; velocity sigma 0.03) and calibrated the 90 % interval half widths on 18,696 used training rows (handgun 12.6 % on 4,288 rows, rifle 6.6 % on 14,408 rows). A source class with fewer than 5 used validation rows in a split is omitted from the table, and so is any class row of that split from which an omitted class could be derived (all rows minus the published classes).

| Validation split                       | Rows         | Velocity median | Velocity P90 | Coverage | PIT deciles (%)                               |
| -------------------------------------- | ------------ | --------------- | ------------ | -------- | --------------------------------------------- |
| All (validation split)                 | 5,750/10,948 | 4.14 %          | 11.26 %      | 85.4 %   | 16.6 13.4 12.1 10.0 8.8 7.9 7.9 7.1 7.0 9.3   |
| All, class `maker-tested`              | 5,657/10,754 | 4.13 %          | 11.17 %      | 85.6 %   | 16.5 13.4 12.1 10.0 8.9 7.9 8.0 7.2 6.9 9.2   |
| All, class `independent`               | 13/25        | 3.45 %          | 8.80 %       | 100.0 %  | 0.0 23.1 0.0 23.1 7.7 30.8 7.7 7.7 0.0 0.0    |
| All, class `other`                     | 80/169       | 4.88 %          | 20.09 %      | 73.8 %   | 23.8 7.5 12.5 12.5 5.0 5.0 1.3 5.0 10.0 17.5  |
| Leave-one-source-out (12 sources)      | 1,915/10,948 | 4.00 %          | 10.65 %      | 85.6 %   | 16.7 15.6 10.9 9.7 9.3 7.4 7.3 7.5 6.9 8.9    |
| Leave-one-source-out, `maker-tested`   | 1,915/10,754 | 4.00 %          | 10.65 %      | 85.6 %   | 16.7 15.6 10.9 9.7 9.3 7.4 7.3 7.5 6.9 8.9    |
| Charge ratio bottom 10 % (<= 0.034)    | 906/1,115    | 7.14 %          | 16.76 %      | 77.9 %   | 20.0 15.7 10.6 7.1 4.9 5.0 8.3 6.8 7.0 14.8   |
| Charge ratio bottom, `maker-tested`    | 888/1,079    | 7.02 %          | 16.63 %      | 78.3 %   | 19.8 15.5 10.6 7.2 5.0 5.1 8.4 7.0 7.0 14.4   |
| Charge ratio top 10 % (>= 0.505)       | 412/831      | 2.77 %          | 6.12 %       | 91.7 %   | 10.0 12.9 10.9 10.4 10.9 9.7 7.3 8.7 10.0 9.2 |
| Barrel length bottom 10 % (<= 127 mm)  | 588/794      | 6.60 %          | 19.80 %      | 69.4 %   | 7.7 8.3 10.7 8.5 10.4 7.0 6.6 6.6 3.6 30.6    |
| Barrel length bottom, `maker-tested`   | 575/761      | 6.56 %          | 19.78 %      | 69.6 %   | 7.3 8.3 10.4 8.3 10.6 7.1 6.8 6.8 3.7 30.6    |
| Barrel length bottom, `other`          | 13/33        | 9.75 %          | 21.84 %      | 61.5 %   | 23.1 7.7 23.1 15.4 0.0 0.0 0.0 0.0 0.0 30.8   |
| Barrel length top 10 % (>= 620 mm)     | 326/1,791    | 2.79 %          | 6.38 %       | 91.4 %   | 17.2 16.3 15.0 13.8 8.9 10.1 7.1 3.7 5.5 2.5  |
| Barrel length top, `maker-tested`      | 311/1,737    | 2.81 %          | 6.39 %       | 91.0 %   | 17.7 15.8 15.4 12.9 8.7 10.6 7.1 3.9 5.5 2.6  |
| Bore diameter bottom 10 % (<= 6.02 mm) | 309/1,148    | 3.07 %          | 6.77 %       | 90.0 %   | 17.5 13.6 12.6 9.4 9.7 7.4 5.8 10.0 8.1 5.8   |
| Bore diameter bottom, `maker-tested`   | 309/1,146    | 3.07 %          | 6.77 %       | 90.0 %   | 17.5 13.6 12.6 9.4 9.7 7.4 5.8 10.0 8.1 5.8   |
| Bore diameter top 10 % (>= 9.91 mm)    | 1,681/2,298  | 5.74 %          | 13.24 %      | 88.2 %   | 16.6 14.5 15.1 10.7 8.7 7.2 8.8 6.8 5.8 5.8   |
| Bore diameter top, `maker-tested`      | 1,666/2,259  | 5.73 %          | 13.17 %      | 88.2 %   | 16.6 14.5 14.8 10.7 8.8 7.3 8.9 6.9 5.7 5.7   |
| Bore diameter top, `other`             | 15/34        | 6.90 %          | 22.85 %      | 86.7 %   | 13.3 13.3 40.0 6.7 0.0 0.0 0.0 0.0 13.3 13.3  |

- Rows not used on the validation split (`All`, 10,948 in split, 5,750 used): 3,535 without a case capacity, 1,330 refused by the model, 232 unknown cartridge, 101 without a fitted powder model.
- Shotshell-only powders: not counted apart, as in the run above.
- Pressure on the validation split (2,302 rows with a printed peak pressure in bar; CUP rows carry no pressure): median 23.1 %, P90 83.9 %; no class line is published, since `independent` and `other` have fewer than 5 pressure rows each. Charge elasticity (`All`): velocity ratio 1.021 (360 groups), pressure ratio 2.230 (171 groups).
- Leave-one-source-out pools 12 stated sources (0 omitted); powders that appear in only one source have no training rows from another source and count as `noPowderModel`, leaving 1,915 cross-source rows (all `maker-tested`).
- Inputs the rows do not carry follow the same stand-in bullet and barrel rules as above. The `independent` class (13 used rows, 7 cartridges) and `other` class (80 used rows, 24 cartridges) hold few rows in this collection; per-tail class rows are omitted where they hold fewer than 5 used rows or would let one be derived. The run took 44 min on one core.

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

| Question                                       | Options                                                                                         | Recommendation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Reasoning                                                                                                                                                                                                                                                                                                                                        | Cost of being wrong                                                                                       | Default                                                                             |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Which models may be called validated           | All interior outputs; velocity of the powder fit only; none until 1.0                           | The interior velocity prediction of the powder fit, for charges not fired, and only with the held-out numbers next to the word. Pressure is reported where rows carry it and never called validated. The exterior model is verified, a different word                                                                                                                                                                                                                                                                                                                                                                                              | The velocity of an untested charge of a fitted powder is what the rows measure. Pressure printed in a source is a sample under its own conventions. The exterior model has no measured trajectories in the data, only closed forms and independent integrations to compare with                                                                  | Low: a model is added to the list when it has held-out numbers                                            | As recommended                                                                      |
| Thresholds                                     | Median 1 % and P90 2 % as claims; as targets for adopting a change; no threshold                | Median 1 % and P90 2 % are targets. A model change is adopted when the validation median falls by at least 0.1 percentage points and P90 does not rise, unless it moves the velocity charge elasticity ratio of all rows further from 1 by more than 0.05: a change with $\lvert r_\text{candidate} - 1 \rvert - \lvert r_\text{baseline} - 1 \rvert > 0.05$ is not adopted. Where either side has no ratio, this clause is not applied and the pull request says so. A model change counts as a gain only where it holds on `maker-tested` and `independent`. No threshold claim until `verify` has produced the baseline on the validation split | A claim fixed before the baseline exists is a guess; the adoption rule only needs a before and an after on the same rows                                                                                                                                                                                                                         | A wrong threshold blocks a good change or admits a bad one, and it is corrected by editing one number     | Report the result as it is                                                          |
| Powders without rows                           | Report nothing; report the error of fitted powders; leave-one-powder-out                        | Leave-one-powder-out as its own line, labeled "powder not in the fitted set". Its P90 is the 90th percentile of the held-out errors of that powder, as defined under Metrics. The half width of the interval shown for an unseen powder is a separate value and is not called P90                                                                                                                                                                                                                                                                                                                                                                  | A powder with no rows has nothing to be held out from; leaving a powder out of the fit and predicting it is the only direct measurement of that case                                                                                                                                                                                             | Low: the line stays empty and the interval stays as it is                                                 | A powder without rows gets no value; the line reads "no data" ([Results](#results)) |
| Where the numbers live and when they are rerun | Generated on every build; hand-updated page; release notes only                                 | The numbers table of this page, updated by hand at each release from `verify --json`. The validation split on every change to model code, the sealed test split once per model version at release                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Rows are not in the repository, so a build cannot regenerate the table. The version hash ties a number to the code that produced it                                                                                                                                                                                                              | Low                                                                                                       | As recommended                                                                      |
| What the app says                              | New on-screen claim; none                                                                       | Nothing new inside the fitted domain, except that the pressure label of the powder tuning screen and of a saved fit on the workbench says it includes the held-out pressure error ([Confidence label](interior-powder-fit.md#confidence-label)). Outside it the existing interval or refusal text stands                                                                                                                                                                                                                                                                                                                                           | The words of this page are for the documentation. A screen claim needs its own wording review                                                                                                                                                                                                                                                    | Low: a claim can be added later                                                                           | No new on-screen claim but the label's held-out pressure error                      |
| Variant harness                                | Checks and adoption rule of the [variant harness](#variant-harness) as a model change; stricter | Stricter than a model change: each scored row also runs at 1.02 times its charge, and a variant whose probe velocity falls below the row's own, or that refuses a probe the baseline runs, fails the falling-velocity check. Besides the adoption rule of Thresholds, the pressure median and P90 of all rows (5 or more pressure rows) and the one-sided 90 % pressure bound of all rows (9 or more sources) must not be above the baseline's; where either side has no such number, its clause is not applied                                                                                                                                    | A ladder step of a printed table can be wide enough to hide a model whose velocity falls between its charges. A search over many variants can buy a lower velocity error with a worse pressure error, which the velocity rule alone would admit, or with pressures predicted below the printed ones, which the absolute errors alone would admit | A good variant dropped is found again by a looser search; a bad one kept still meets the validation split | As recommended                                                                      |
| Publishing aggregates                          | Publish every group; merge small groups                                                         | Source composition is reviewed for every published group, per powder groups included. A powder family with fewer than 5 cartridges in the rows is merged into "other", which is not a guarantee that no source can be recovered                                                                                                                                                                                                                                                                                                                                                                                                                    | Rows of one source can make a group attributable whatever its size                                                                                                                                                                                                                                                                               | A published group can be merged afterwards, a recovered source cannot be taken back                       | 5; another value may be set                                                         |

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
- The [powder fit](interior-powder-fit.md) and [peak-pressure range](interior-pressure-range.md) pages describe the models whose outputs are compared.
- Research log: [burn law constants](../research/interior-burn-law-constants.md), [pressure exponent per powder family, leave one powder out](../research/interior-exponent-per-family-unseen-powder.md), [a new sealed test split by a hash salt](../research/validation-split-salt.md), [a burn coefficient factor per cartridge, on held-out powders](../research/interior-burn-factor-per-cartridge.md).
