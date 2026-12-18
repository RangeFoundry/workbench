---

title: Low fill with low-density powders in the interior model
description: Velocity and pressure error of M3 by load ratio and solid fill for Reload Swiss RS14 and Trail Boss on maker load tables, against every other fitted powder.
---

# Low fill with low-density powders in the interior model

## Question

Interior model ([M3](../models/interior-m3.md)): does M3 predict low-density powders (Reload Swiss RS14, ADI and Hodgdon Trail Boss) too slow at a low load ratio, as an open-source simulator reports for its own model (unverified)?

## Method

M3 ran the maker load table rows of the three powders through `outcomes` of `apps/cli/src/evaluate.ts`, the function `verify --rows` scores with, with the catalog's powder records as they are and stand-in bullets. Only the training and validation splits were read; the test split stays sealed. Per row: the signed relative error of the muzzle velocity and, where the table prints one, of the peak pressure (`signedVelocityError`, `signedPressureError` of `apps/cli/src/metrics.ts`), and the load ratio and solid fill of the charge in the chamber of that run (`loadRatio`, `solidFill` of `packages/ballistics/src/interior/load-file.ts`). Bands fixed before the run: load ratio below 0.45, 0.45 to 0.6, 0.6 to 0.8 and above; solid fill below 0.1, 0.1 to 0.15, 0.15 to 0.2, 0.2 to 0.3 and above.

A control was added after the first run showed a trend: the same errors for every other powder with a fit, on the same splits, and Spearman's rank correlation of error against solid fill per powder with at least 20 rows. Since each powder's fit sets its own offset, the band comparison across powders subtracts each powder's median velocity error. Accept rule: a limit is stated for a powder whose error at low fill lies clearly beyond that of the other powders in the same band.

## Formulas

Relative error of row $i$: $e_i = \hat{y}_i / y_i - 1$, with $\hat{y}_i$ the model's and $y_i$ the printed muzzle velocity or peak pressure. Solid fill $\varphi = m_c / (\rho_s V_c)$ and load ratio $\Lambda = \varphi\,\rho_s / \rho_\text{bulk}$ as in the [load file](../models/interior-m3.md#load-file), with $V_c$ the chamber volume behind the seated bullet ([solid fill limit](./interior-solid-fill-limit.md)).

## Numbers

Rows: RS14 92 table rows, 48 run (44 without a case capacity); ADI Trail Boss 175 rows, 41 run (134 without a case capacity); Hodgdon Trail Boss 7 rows, none run, as its record has no M3 fit. Bulk density: RS14 0.32 g/cm³, the maker's "approx. 320 g/l" ([Reload Swiss](../bibliography.md#reload-swiss)); neither Trail Boss record has one, so their rows have a solid fill but no load ratio.

Over all rows run, velocity error median and P90 of its absolute value: RS14 -1.3 % and 21.7 %, ADI Trail Boss +1.4 % and 19.6 %. Peak pressure median: RS14 +36 % (48 rows), ADI Trail Boss +20.7 % (25 rows).

Velocity error minus the powder's own median, by load ratio, in percent:

| load ratio | RS14 rows |  RS14 | other powders rows | other powders |
| ---------- | --------: | ----: | -----------------: | ------------: |
| below 0.45 |         1 |  -9.0 |                142 |          -3.8 |
| 0.45 – 0.6 |         3 | -12.7 |                198 |          -2.0 |
| 0.6 – 0.8  |        14 |  -6.0 |                553 |          -1.3 |
| 0.8 – 1.0  |         5 | -11.4 |               3076 |          -0.7 |
| 1.0 and up |        25 |  +6.5 |               1915 |          +1.4 |

The same by solid fill, in percent:

| solid fill | RS14 rows |  RS14 | ADI Trail Boss rows | ADI Trail Boss | other powders rows | other powders |
| ---------- | --------: | ----: | ------------------: | -------------: | -----------------: | ------------: |
| below 0.1  |         2 | -13.5 |                   0 |                |                  9 |          +9.4 |
| 0.1 – 0.15 |        13 |  -6.4 |                  12 |           -4.1 |                152 |          -5.6 |
| 0.15 – 0.2 |         8 |  -9.4 |                  18 |           -2.3 |                587 |          -2.0 |
| 0.2 – 0.3  |        24 |  +6.9 |                  11 |           +2.5 |               2189 |          -1.9 |

Rank correlation of velocity error with solid fill: RS14 0.39 (48 rows, permutation p = 0.005), ADI Trail Boss 0.43 (41 rows, p = 0.007), and a median of 0.51 (quartiles 0.33 and 0.71) over the 138 powders with at least 20 rows. For peak pressure: RS14 0.61, ADI Trail Boss 0.73, median 0.54 over 84 powders. Within single cartridges the RS14 correlation is positive in four of five (0.52 to 0.74) and -0.15 in .44 Rem. Mag.

RS14's load ratio runs from 0.28 to 1.55 at the maker's bulk density: 25 of its 48 rows put more powder in the case than its bulk volume behind the seated bullet.

## Result

No change; documented as a limit. RS14: M3's velocity lies 6 to 13 % below the powder's own median below a load ratio of 1, where other powders lie 1 to 4 % below theirs, on 23 rows. ADI Trail Boss follows the other powders. Every fitted powder shows velocity and pressure errors that rise with the fill, so the fit's offset is set by the middle of its rows and low fill comes out slow for all of them; RS14 is the one powder of the three that falls beyond that. Not done: a change to the model or a warning in the app, and Hodgdon Trail Boss, which has no fit.

## Data basis

Measured: maker load tables, not in the repository; only aggregates are stated. The bulk density is public, from the maker.

## Where in the app

- `apps/cli/src/evaluate.ts`, `outcomes`.
- `apps/cli/src/metrics.ts`, `signedVelocityError`, `signedPressureError`.
- `packages/ballistics/src/interior/load-file.ts`, `loadRatio`, `solidFill`.
- `packages/catalog/records/powders/reload-swiss-rs14.json`, `packages/catalog/records/powders/adi-trail-boss.json`, `packages/catalog/records/powders/hodgdon-trail-boss.json`.
- Model page: [M3 interior model](../models/interior-m3.md#limits).

## Confidence

Low: RS14's shift rests on 23 rows from five cartridges, and its load ratio above 1 on half of its rows leaves its bulk density or the chamber volumes of these runs in doubt.
