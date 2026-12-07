---

title: Ballistic coefficients by velocity band
description: Banded G1 ballistic coefficients against single top-band G1 and G7 trajectories at 600, 1000 and 1500 m, schema overlap validation and catalog record cleanup.
---

# Ballistic coefficients by velocity band

## Question

Exterior ballistics: how much does simulating a bullet with the maker's velocity-banded ballistic coefficients change drop at 600, 1000 and 1500 m compared with keeping only the top-band G1 value, and do closed forms and truing still hold?

## Method

We audited every bullet record in the catalog against its maker's published documentation, tightened the bullet schema so overlapping velocity bands of one drag model and negative band thresholds are refused, and evaluated trajectories with `trajectory` (point-mass model, ICAO sea-level standard air, 100 m zero, 45 mm sight height, 254 mm right-hand twist, zero wind, no Coriolis) at 600, 1000 and 1500 m.

Worked example: Sierra #2200 (`.30 Cal 168 gr HPBT MatchKing`, 7.823 mm, 10.886 g, muzzle velocity 810 m/s), comparing:

- Banded G1 from Sierra's official Rifle Ballistic Coefficients chart (`bc-chart-rifle.pdf`, p. 11, retrieved 2026-12-07): 0.462 at 2600 fps (792.48 m/s) and above, 0.447 between 2100 and 2600 fps (640.08 m/s), 0.424 between 1600 and 2100 fps (487.68 m/s), and 0.405 at 1600 fps and below.
- Single top-band G1 (0.462 from 0 m/s), the value the catalog held before.
- Single G7 (0.224 from 0 m/s) from Sierra's product page, as a cross-check.

We also checked constant-factor drag truing (`trueDrag`, synthetic truth scaled by $k = 1.04$ at 600 and 1000 m) on the banded bullet and ran the exterior closed-form and truing test suites.

## Formulas

Band selection and exact event restarts follow the [drag](../models/exterior-drag.md#velocity-bands) and [point-mass](../models/exterior-point-mass.md#numerical-method) model pages. For bands $(C_k, v_k)$ sorted by ascending $v_k$:

$$
k = \max\{\,j : v_j \le \lvert\vec v_a\rvert\,\}, \qquad k = 0 \ \text{when no } v_j \le \lvert\vec v_a\rvert
$$

The Dormand-Prince 5(4) integrator holds the active band constant within each step and restarts at each threshold crossing $\lvert\vec v_a\rvert - v_k = 0$ via terminal event root-finding, avoiding integration across the step discontinuity ([Hairer 1993](../bibliography.md#hairer-1993), section II.6). Each published threshold in ft/s converts exactly to m/s by multiplying by $0.3048$.

## Numbers

Worked example for Sierra #2200 at $v_0 = 810$ m/s, sea-level ICAO air, 100 m zero:

| Range  | Single top G1 (0.462) drop | Banded G1 drop         | Banded minus single G1 | Single G7 (0.224) drop | Banded G1 speed / Mach |
| ------ | -------------------------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- |
| 600 m  | 3.2266 m (5.38 mrad)       | 3.3011 m (5.50 mrad)   | +0.0745 m (+0.12 mrad) | 3.2935 m (5.49 mrad)   | 451.1 m/s (Mach 1.33)  |
| 1000 m | 13.7668 m (13.77 mrad)     | 14.6126 m (14.61 mrad) | +0.8457 m (+0.85 mrad) | 14.6455 m (14.64 mrad) | 312.5 m/s (Mach 0.92)  |
| 1500 m | 47.7547 m (31.83 mrad)     | 52.0741 m (34.70 mrad) | +4.3193 m (+2.88 mrad) | 52.4813 m (34.97 mrad) | 249.5 m/s (Mach 0.73)  |

- At 600, 1000 and 1500 m, banded G1 closely tracks single G7 (within 0.008 m, 0.033 m and 0.407 m), whereas the single top-band G1 under-predicts drop by 0.075 m, 0.846 m and 4.319 m (up to 2.88 mrad at 1500 m).
- Constant drag factor truing (`trueDrag`) on the 4-band Sierra #2200 shot recovered $k = 1.040000$ ($\chi^2 = 3.57 \times 10^{-18}$).
- Closed-form and truing suites (`exterior-closed-form.test.ts`, `exterior-trajectory.test.ts`, `exterior-truing.test.ts`, `exterior-muzzle-velocity.test.ts`, `exterior-drag.test.ts`): 144 of 144 tests passed.
- Catalog audit: 181 Sierra records updated with verified velocity bands from Sierra's rifle and handgun PDF charts; 3 PDF-matched Sierra records left single-valued (stock #8805 has a printed threshold typo "100 fps" in the handgun PDF; #1380 and #1833 have newer product-page G1 values that differ from the older PDF chart); all 41 duplicate-model Cutting Edge records resolved to one value per drag model with stated notes (24 ESP Raptor bullets kept tipped 250 yd G1 matching stored OAL; 17 MTH, MTAC, Lazer and MAXIMUS bullets kept Applied Ballistics LLC values while noting Oehler 89 values).

## Result

Improved. Adopted: schema refuses negative `minVelocity` and overlapping bands of one drag model; plausibility check compares top bands for the G7-to-G1 ratio; 181 Sierra records carry published velocity bands with PDF source and retrieval date; 41 Cutting Edge duplicate-model records keep one value per drag model with notes. The exterior solver already implemented band selection and exact threshold restarts as documented in the model pages, so no solver smoothing ramp was added.

## Data basis

Public: official manufacturer publications from Sierra Bullets (`https://sierrabullets.com/content/ballistic-coefficients/bc-chart-rifle.pdf`, `https://sierrabullets.com/content/ballistic-coefficients/bc-chart-handgun.pdf`, retrieved 2026-12-07) and Cutting Edge Bullets (`https://cdn.shopify.com/s/files/1/0838/7185/8986/files/TechDataSheets2026a.pdf`, retrieved 2026-12-07), plus analytic closed forms and synthetic truing checks.

## Where in the app

- `packages/schema/src/bullet.ts`, `packages/schema/test/schema.test.ts`.
- `packages/catalog/src/plausibility.ts`, `packages/catalog/test/plausibility.test.ts`.
- `packages/ballistics/src/exterior/trajectory.ts`, `packages/ballistics/src/exterior/truing.ts`.
- `packages/catalog/records/sources/sierra-bullets-ballistic-coefficients-rifle.json`, `packages/catalog/records/sources/sierra-bullets-ballistic-coefficients-handgun.json`.
- Model pages: [drag](../models/exterior-drag.md), [point mass](../models/exterior-point-mass.md), [truing](../models/exterior-truing.md).

## Confidence

High: every catalog band comes directly from the maker's own published PDF, the schema and catalog validation pass with zero errors, and the solver matches the documented threshold-restart model with all exterior tests passing.
