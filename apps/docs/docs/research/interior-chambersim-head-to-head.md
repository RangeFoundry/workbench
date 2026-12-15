---

title: M3 against ChamberSim Reloaded on measured and maker loads
description: Velocity and peak pressure errors of M3 and of ChamberSim Reloaded's Physical Model on the 29 measured loads of its repository and on maker loads of N140, N150, Varget and H4350, with one statistic for both.
---

# M3 against ChamberSim Reloaded on measured and maker loads

## Question

Interior model ([M3](../models/interior-m3.md), [powder fit](../models/interior-powder-fit.md)): on the same loads, how do the velocity and peak pressure errors of M3 compare with those of ChamberSim Reloaded (CSR), measured with one statistic?

## Method

CSR at commit `721b2d55e03eb46077e19fc033bc4a30ec683c04` (2026-12-14) was built headless in a container (Ubuntu 24.04, Qt 6, its `csr_eval` tool) and run as an outside binary with `--profile physical`, its default Physical Model. No CSR code is in this repository. M3 ran the same loads with the catalog's powder records (`m3`, no refit constants), all three splits, so no load was left out by its split. It ran through `outcomes` of `apps/cli/src/evaluate.ts`, the function `verify` scores with, called from a script outside the repository: `verify --rows` reads maker tables and gives each a stand-in bullet, while these loads need their own bullets. The script reads each CSR measurement file into one row per load (cartridge, synthetic bullet, powder, charge, barrel length, cartridge overall length, velocity, peak pressure) by the mapping below.

Two load sets:

- Measured: the 29 loads of CSR's `data/measurements/` (CC BY-SA 4.0): a proof house in Munich, the DEVA test lab, two proof house .357 Magnum loads and 15 chronograph loads of the CSR project. 12 have a peak pressure.
- Reference: maker loads of the four powders. N140 and N150: the maximum loads in .308 Win. and 6.5 Creedmoor of Vihtavuori's reloading data file of 2026-09-14, extracted with CSR's `vv_extract.py` (321 loads, velocity only). Varget and H4350: every load with a piezo pressure in PSI of the .308 Win., .30-06 and 6.5 Creedmoor tables of Hodgdon's 2021 Annual Manual (64 loads, start and maximum).

Mapping of the inputs, the same for both models:

- Bullet: one synthetic record per load with CSR's diameter, mass and length (from its bullet records or its length estimate), a boat tail where CSR has one. Construction: monolithic for Barnes, Fox, HDB and the GMX, E-Tip and MFTX bullets, else cup-and-core; it sets M3's start pressure.
- Charge, barrel length, cartridge overall length: as in the load. Temperature: each model's default.
- Case volume: M3 takes the catalog capacity (9 mm Luger, .223 Rem., .40 S&W, .308 Win., .357 Magnum, 6.5 Creedmoor). For the seven cartridges without one (.458 SOCOM, 6.5x55 SE, 8x57 IS, 9.3x62, .222 Rem., .45-70, .30-06) it takes CSR's caliber value V. A second CSR run scaled its case volume to the catalog's (`case_scale`).
- Velocities are compared as printed, at the muzzle; the proof house measured at 2.5 m.

Metric, fixed before the run: the relative error of each load, model over measured minus 1, on the loads both models ran. Per group: the root mean square and the P90 (nearest rank) of its absolute value, and the mean as bias.

## Formulas

Relative error of load $i$: $e_i = \hat{y}_i / y_i - 1$, with $\hat{y}_i$ the model's muzzle velocity or peak breech pressure and $y_i$ the measured or printed one. $\text{rms} = \sqrt{\tfrac{1}{n}\sum e_i^2}$; $\text{P90}$ is the $\lceil 0.9 n \rceil$-th smallest $|e_i|$.

## Numbers

Coverage: CSR ran 27 of the 29 measured loads (no record for Vectan SP10; the .40 S&W RS20 load was left out by `csr_eval`), M3 28 (it refuses the 9.3x62 RS60 load). Of the 385 reference loads CSR ran 380 and M3 302. M3 refuses 83 of them with `chamberVolume`: 80 in .308 Win. (78 of them N140 and N150 maximum loads) and 3 in 6.5 Creedmoor, where covolume times charge reaches the chamber volume behind the bullet ([limit](../models/interior-m3.md)).

Errors in percent, on the loads both ran:

| group             | both | v rms CSR | v rms M3 | v P90 CSR | v P90 M3 | with p | p rms CSR | p rms M3 | p P90 CSR | p P90 M3 | v bias CSR / M3 | p bias CSR / M3 |
| ----------------- | ---: | --------: | -------: | --------: | -------: | -----: | --------: | -------: | --------: | -------: | --------------: | --------------: |
| measured, all     |   26 |       4.3 |      2.8 |       6.6 |      3.5 |     12 |       7.7 |     39.8 |       7.9 |     64.9 |     -2.8 / -0.3 |    +2.2 / +32.4 |
| measured: N110    |    2 |       3.4 |      6.6 |       4.5 |      8.9 |      1 |      24.2 |     64.9 |      24.2 |     64.9 |     -3.1 / +5.9 |   +24.2 / +64.9 |
| measured: N120    |    1 |       4.7 |      1.8 |       4.7 |      1.8 |      1 |       1.5 |     71.4 |       1.5 |     71.4 |     -4.7 / +1.8 |    +1.5 / +71.4 |
| measured: N133    |    2 |       3.7 |      1.2 |       4.1 |      1.7 |      2 |       0.9 |     19.8 |       1.3 |     24.0 |     -3.6 / -0.7 |    -0.6 / +19.2 |
| measured: N135    |   10 |       5.6 |      1.8 |       6.6 |      2.7 |      0 |           |          |           |          |     -5.4 / -1.3 |                 |
| measured: N140    |    2 |       1.6 |      1.4 |       2.0 |      1.7 |      2 |       5.8 |     58.4 |       7.9 |     60.6 |     -1.6 / +1.4 |    +5.1 / +58.4 |
| measured: N320    |    1 |       4.4 |      1.6 |       4.4 |      1.6 |      1 |       0.6 |     32.0 |       0.6 |     32.0 |     +4.4 / -1.6 |    -0.6 / +32.0 |
| measured: N340    |    3 |       0.5 |      3.4 |       0.7 |      3.6 |      3 |       4.2 |     17.9 |       6.1 |     20.4 |     +0.4 / -3.3 |    -3.7 / +17.9 |
| measured: RS30    |    2 |       5.5 |      2.6 |       7.4 |      3.5 |      0 |           |          |           |          |     -5.0 / -2.3 |                 |
| measured: RS40    |    2 |       2.3 |      2.9 |       2.5 |      3.5 |      2 |       2.4 |      6.1 |       3.3 |      7.3 |     +2.2 / +2.9 |     +1.9 / +6.0 |
| measured: RS60    |    1 |       2.2 |      0.6 |       2.2 |      0.6 |      0 |           |          |           |          |     +2.2 / +0.6 |                 |
| reference, all    |  299 |       3.1 |      2.7 |       5.0 |      4.4 |     59 |       8.4 |     15.2 |      15.3 |     27.1 |     -2.2 / -0.2 |     -2.4 / -1.9 |
| reference: N140   |  119 |       3.5 |      2.5 |       5.5 |      4.0 |      0 |           |          |           |          |     -2.7 / -0.4 |                 |
| reference: N150   |  121 |       3.2 |      2.5 |       5.0 |      4.0 |      0 |           |          |           |          |     -2.3 / +0.4 |                 |
| reference: Varget |   28 |       1.4 |      2.5 |       2.7 |      4.5 |     28 |       8.8 |     16.3 |      16.3 |     28.7 |     -0.6 / -0.5 |     -3.2 / -0.8 |
| reference: H4350  |   31 |       1.9 |      4.0 |       3.3 |      5.9 |     31 |       7.9 |     14.1 |      12.4 |     24.4 |     -1.1 / -1.8 |     -1.7 / -2.8 |

With CSR's case volume scaled to the catalog's, CSR gives velocity rms 4.2 and pressure rms 9.4 on the measured loads, velocity rms 2.7 and pressure rms 8.4 on the reference loads; M3 is unchanged. The conclusions below hold under either volume. At the earlier commit `ee01449d` only the Reload Swiss rows differ (its refit of 14 Reload Swiss powders), and the overall rms and P90 are the same.

The 10 chronograph loads of N135 have no measured pressure. M3 puts all 10 above the C.I.P. maximum pressure $P_\text{max}$ of their cartridge (5,580 to 7,385 bar in .308 Win., $P_\text{max}$ 4,150 bar) and 8 above the proof pressure $P_E$. CSR puts 1 above $P_\text{max}$.

## Result

no change. Documented as a finding, not adopted. On velocity, over the loads both models ran, M3 is at least as close as CSR in aggregate: rms 2.8 against 4.3 % on the measured loads, 2.7 against 3.1 % on the reference loads. That does not hold per powder: on the Varget and H4350 loads M3's velocity rms is the higher, and the reference aggregate leaves out the 83 loads M3 refuses. On peak pressure M3 is far off: rms 39.8 against 7.7 % on the 12 measured pressures, all of them Vihtavuori or Reload Swiss powders, with M3 too high on all 12. On the Hodgdon pressures, of tables that print a pressure, it is 15.2 against 8.4 %. The pattern fits a burn coefficient and energy pair fitted to velocities only: Vihtavuori's tables print no pressure, so the pair is not separated, and the pressure is not constrained. The N140 and N150 rank swap of RangeFoundry/workbench#372 is the same symptom.

Recommendations, each its own change:

- Fit the energy of the Vihtavuori powders under a prior from the maker's published energy content, as CSR uses it, and score the refit on these 12 measured pressures: run, and not adopted ([energy prior](#energy-prior)).
- Keep the 29 measured loads as an outside check of each powder refit, run as here: the rows stay outside the repository (confidence medium).
- The `chamberVolume` limit refuses 78 of the 227 maker maximum loads of N140 and N150 in .308 Win., so the powder fit cannot use such compressed loads either (confidence high for the count, low for the effect on the fit).

The two models' scores on the measured loads are not equally independent: CSR picked the burn form of N110 on the proof house load, and the DEVA N140 pressures led to its burn-form references (`analysis/form_references.json`). M3's fit read none of these loads, as far as the repository shows. On the reference loads both have fitted the same makers' tables, so neither score is held out.

## Energy prior

The follow-up of the first recommendation (RangeFoundry/workbench#381), run outside the repository by the method above with guards fixed before the run. The 29 Vihtavuori records carry the energy content of page 5 of Vihtavuori's Industrial Propellants brochure 2022 as `heatOfExplosion` (N140: 3.70 MJ/kg against a record energy of 2.87 MJ/kg). M3 was fitted on the training split, held out the validation split and the 29 measured loads, and scored on the 12 measured pressures.

Errors in percent, on the 12 measured pressures:

- Energy prior on `heatOfExplosion`, sigma 0.05 (`--energy published`): the velocity rows pull the energy below the record value, not up to the center (N140 from 2.87 to 2.61 MJ/kg against a center of 3.70). Pressure rms 84.2 against 82.3 of the default fit on the same split.
- Energy fixed at `heatOfExplosion`, burn coefficient refit: against the catalog records of the table above, the pressure median falls from 20.4 to 14.9 and the bias from +32 to +12, but the rms rises from 39.8 to 42.8, and the measured velocity rms from 2.7 to 6.7. The rifle powders come closer (N140 from +56 / +61 to +13 / +17, N120 in .458 SOCOM from +71 to +40, N133 from +14 / +24 to +7 / +15); the handgun powders overshoot (N340 in 9 mm Luger from +16 to +20 to -25 to -28, N320 from +32 to -15).
- Failed guards, so no record was refit: N140 energy above 3.3 MJ/kg, no measured pressure under-predicted by more than 10 %, velocity held. Neither variant reaches the target, a pressure rms below 25 %.

Reading: the energy M3 needs differs by barrel class, so the gap sits in a term the energy absorbs (heat loss, or the start pressure in short barrels), not in the energy level alone (confidence medium). The heat values and `fit --energy published` ([CLI](../cli.md#energy-under-a-published-heat-prior)) stay for studies; the powder records keep their fitted energies, so no prediction changes.

## Data basis

public. CSR's measured loads (CC BY-SA 4.0, https://github.com/Schildkroet/ChamberSim-Reloaded/tree/721b2d55e03eb46077e19fc033bc4a30ec683c04/data/measurements), Vihtavuori's public reloading data file, its Industrial Propellants brochure 2022 (https://vihtavuori.com/wp-content/uploads/2025/11/Vihtavuori-IP-brochure-2022_ENG.pdf) and Hodgdon's 2021 Annual Manual (a public PDF of hodgdonpowderco.com). No load row is copied here; only the aggregate errors are.

## Where in the app

`apps/cli/src/evaluate.ts`, `packages/ballistics/src/interior/model.ts`, `packages/catalog/records/powders/vihtavuori-n140.json`, `packages/catalog/records/powders/vihtavuori-n150.json`, [M3](../models/interior-m3.md), [powder fit](../models/interior-powder-fit.md), [ChamberSim overlap](./interior-chambersim-overlap.md).

## Confidence

medium: the pressure gap is large and one-sided, but it rests on 12 measured pressures of 7 powders, 10 of them one maker's, with inputs (case volume, bullet length, construction) mapped by hand.
