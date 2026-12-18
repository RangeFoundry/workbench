---

title: Energy prior on measured pressures
description: Whether fitting the Vihtavuori powder energies toward their published heat, or fixing them there, brings M3 closer to 12 pressures measured outside the maker tables.
---

# Energy prior on measured pressures

## Question

Interior model ([M3](../models/interior-m3.md)): does an energy prior on the maker's published heat of explosion, or fixing the energy there, lower the pressure error on loads measured outside the maker tables ([outside check](../models/validation.md#measured-outside-check))?

## Method

Follow-up of RangeFoundry/workbench#381. The 29 Vihtavuori records carry the energy content of page 5 of Vihtavuori's Industrial Propellants brochure 2022 as `heatOfExplosion` (N140: 3.70 MJ/kg against a record energy of 2.87 MJ/kg). M3 was fitted on the training split, held out the validation split and the 29 measured loads, and scored on the 12 measured pressures. Guards fixed before the run: N140 energy above 3.3 MJ/kg, no measured pressure under-predicted by more than 10 %, velocity held. Target: a pressure rms below 25 %.

## Numbers

Errors in percent, on the 12 measured pressures:

- Energy prior on `heatOfExplosion`, sigma 0.05 (`--energy published`): the velocity rows pull the energy below the record value, not up to the center (N140 from 2.87 to 2.61 MJ/kg against a center of 3.70). Pressure rms 84.2 against 82.3 of the default fit on the same split.
- Energy fixed at `heatOfExplosion`, burn coefficient refit: the pressure median falls from 20.4 to 14.9 and the bias from +32 to +12, but the rms rises from 39.8 to 42.8, and the measured velocity rms from 2.7 to 6.7. The rifle powders come closer (N140 from +56 / +61 to +13 / +17, N120 in .458 SOCOM from +71 to +40, N133 from +14 / +24 to +7 / +15); the handgun powders overshoot (N340 in 9 mm Luger from +16 to +20 to -25 to -28, N320 from +32 to -15).

## Result

Not adopted. Both variants fail the guards and neither reaches the target, so no record was refit. The energy M3 needs differs by barrel class, so the gap sits in a term the energy absorbs (heat loss, or the start pressure in short barrels), not in the energy level alone. The heat values and `fit --energy published` ([CLI](../cli.md#energy-under-the-published-heat)) stay for studies; the powder records keep their fitted energies, so no prediction changes.

## Data basis

public. Vihtavuori's public reloading data file and its Industrial Propellants brochure 2022 (https://vihtavuori.com/wp-content/uploads/2025/11/Vihtavuori-IP-brochure-2022_ENG.pdf), and the measured loads of `apps/cli/validation/measured-loads/`. No load row is copied here; only the aggregate errors are.

## Where in the app

`apps/cli/src/evaluate.ts`, `packages/ballistics/src/interior/model.ts`, `packages/catalog/records/powders/vihtavuori-n140.json`, `packages/catalog/records/powders/vihtavuori-n150.json`, [M3](../models/interior-m3.md), [powder fit](../models/interior-powder-fit.md).

## Confidence

medium: the pressure gap is large and one-sided, but it rests on 12 measured pressures of 7 powders, 10 of them one maker's, with inputs (case volume, bullet length, construction) mapped by hand.
