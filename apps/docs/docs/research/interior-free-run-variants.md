---

title: Free run to the lands
description: Three variants of the bore resistance between shot start and the lands, their peak pressure and muzzle velocity on the 308 Win. and 9 mm Luger reference runs at jumps of 0 to 4 mm, and the measurement that chooses one by held-out error.
---

# Free run to the lands

## Question

[M3 interior model](../models/interior-m3.md#bore-resistance) with the [powder fit](../models/interior-powder-fit.md): which bore resistance between shot start and the lands, the free run of a seated bullet with a jump, predicts the held-out load rows best once the burn coefficients are refitted under it?

## Method

Every catalogue powder record with interior parameters (223) has the same bore-resistance law: friction stress 4.2 bar, oversize coefficient 1.3, engraving fraction 0. The record law therefore has a friction pressure $p_f$ and no engraving ramp, and today's load has the same resistance at every jump. The command line's load of a row (`loadOf`) starts a ramp at travel 0; the workbench moves it to the jump (`rampAtJump`, [research entry](interior-engraving-ramp-at-jump.md)); on the record law both give the same load.

Variants, each laid over the load the records give (`apps/cli/src/free-run.ts`):

- Today: the load as it is.
- Ramp (a): the engraving ramp starts at the jump; over the free run only the friction acts, as the workbench's `rampAtJump`. On the record law it equals today; it differs only for records with an engraving ramp.
- Start (b): as (a), and over the free run the resistance at shot start of the jammed load is held constant.
- Neck (c): as (a), and a neck-friction term acts over the seating depth at every jump.

Reference runs: the 308 Win. and 9 mm Luger runs of [Defaults and their effect on the predicted pressure](../models/interior-m3.md#defaults-and-their-effect-on-the-predicted-pressure), with the start pressure the workbench takes for them (29.2 and 30.8 MPa), at jumps of 0, 0.5, 1, 2 and 4 mm with the COAL held, so only the free run changes. Burn coefficients of the records, not refitted: the refit needs the load rows. Neither bullet record has a nose length, so the seating gives no jump for them; the jump of each column is imposed.

Held-out measurement: the [validation protocol](../models/validation.md), the test split not run. For today and each variant, the burn coefficient of each powder is fitted on its training rows as `fit` does by default (velocity sigma 0.03), then the training and validation rows are scored under the same variant. The run is held out for the burn coefficients only: the record energies, the friction constants and the start-pressure rule were fitted on the rows of the split rule without a salt ([Split](../models/validation.md#split)). (b) reads the start pressure and (c) the friction, both fitted under today's free run, so the comparison leans toward today. The jump of a row is the one its seating gives (`seat`): the nominal C.I.P. leade contact less the bullet's position at the row's COAL (else L6), with no lands contact of a rifle. It needs a nose length the bullet record gives or lets the outline derive, else no jump is given; a row without a jump runs at a jump of 0, where (a) and (b) equal today. (b) changes most in the first half millimetre, so the uncertainty of the nominal jump weighs most there.

Each variant is compared with today on the rows both use: a row either refuses counts as not used by both, and the rows each alone refuses are counted apart. Errors as on the validation page. The script prints today's fit, and per variant and split today's (`before`) and the variant's (`after`) errors on the shared rows, as the other before-and-after scripts print them (`apps/cli/src/before-after.ts`): used rows, velocity and pressure median and P90 and the velocity charge elasticity ratio ([Metrics](../models/validation.md#metrics)), on all rows, per source class and per barrel class. It adds the one-sided 90 % pressure bound by source of each side and the used rows with a jump above 0. A group statistic, the elasticity ratio included, stands on 5 used rows at least, the pressure bound on 9 sources; the script prints no row, powder, cartridge, source or table name.

Accept rule, fixed before any result, on the validation rows a variant and today both use: the adoption rule of the [validation page](../models/validation.md) with the pressure added. The variant qualifies where its median velocity error is at least 0.1 percentage points below today's with a P90 not above today's, on all rows and on `maker-tested` and `independent` each; its pressure median and P90 and pressure bound are each not above today's; and its velocity charge elasticity ratio moves no more than 0.05 further from 1 (not applied where either side has no ratio, which the output shows as null). The choice is the qualifying variant of the largest drop; where none qualifies, today stays. Where any other of these values is not printed, for today or any variant, the rule decides nothing (`choice` null). The pressure errors are absolute, so the one-sided bound is the guard against a variant that fits velocities by predicting lower pressures than printed.

Command, from the repository root after `pnpm run build`:

```sh
node apps/cli/scripts/free-run.mts --rows <rows.csv|folder> [--records <dir>]...
```

## Formulas

With $j = \max(0, \text{jump})$, $p_\text{st}$ the start pressure, $p_f$ the friction pressure, $p_e(x)$ the record law's engraving profile starting at travel 0 and $F_r(x) = A\,(p_f + p_e'(x))$ as in the model:

- (a): $p_e'(x) = p_e(x - j)$.
- (b): $p_e'(x) = h$ for $0 \le x < j$, else $p_e(x - j)$, with $h = \max(0,\ p_\text{st} - p_f,\ p_e(0))$. The total resistance over the free run is $\max(p_\text{st},\ p_f + p_e(0))$, the resistance a jammed bullet meets at shot start, so the shot start itself does not change. With $j = 0$ the load is today's.
- (c): $p_e'(x) = p_e(x - j) + p_f \max(0,\ s - x) / L$, with $s$ the seating depth limited to $0 \le s \le L$ and $L$ the bullet length, the bearing of the record friction. It is the record friction stress $\tau_f$ with its oversize factor on the bullet side area still in the case neck, $\pi G_1 (s - x)$, and acts at every jump, as the neck grips a jammed bullet too. Where $p_f (1 + s / L) + p_e(-j)$ ($p_e(0)$ at $j = 0$, 0 at $j > 0$) is above $p_\text{st}$ it raises the resistance at travel 0 above the start pressure and so delays the shot start; on the reference runs it stays below (13.7 and 4.7 MPa against 29.2 and 30.8 MPa).

Where a step inside the profile meets (a ramp after a hold or on a neck term), a second point 1 nm after it takes the step, as the travels of a profile rise; on the record law no such step arises.

Choices of the model, not taken from a source: (b) holds the start pressure, not the record law's start resistance $\phi_e p_\text{st}$, which is 0 on every record and would make (b) equal (a); (c) takes the record friction stress, not an outside fitted value; the seating depth stands in for the neck contact length, as the bullet length stands in for the bearing length. The fitted start pressure already holds the neck pull ([M3 interior model](../models/interior-m3.md), "Neck pull and crimp are not inputs"), so (c) may count part of it twice; the refit of the burn coefficients does not separate the two. ChamberSim Reloaded holds its start resistance as a constant force over the free run and adds a case-neck friction, stress times $\pi D$ times the remaining seating depth, reporting −1 to −3 % peak pressure for jumps of 0.5 to 4 mm after that change (https://github.com/Schildkroet/ChamberSim-Reloaded/blob/main/docs/SOLVER.md, "Solver models"; unverified, a different model and fit).

## Numbers

Reference runs, record burn coefficients, peak breech pressure and muzzle velocity, model output, not load data:

| Run        | Variant | Jump 0             | 0.5 mm             | 1 mm               | 2 mm               | 4 mm               |
| ---------- | ------- | ------------------ | ------------------ | ------------------ | ------------------ | ------------------ |
| 308 Win.   | Today   | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s |
| 308 Win.   | (a)     | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s | 4,160 bar, 823 m/s |
| 308 Win.   | (b)     | 4,160 bar, 823 m/s | 4,672 bar, 843 m/s | 4,762 bar, 847 m/s | 4,854 bar, 850 m/s | 4,940 bar, 853 m/s |
| 308 Win.   | (c)     | 4,287 bar, 829 m/s | 4,287 bar, 829 m/s | 4,287 bar, 829 m/s | 4,287 bar, 829 m/s | 4,287 bar, 829 m/s |
| 9 mm Luger | Today   | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s |
| 9 mm Luger | (a)     | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s | 1,866 bar, 303 m/s |
| 9 mm Luger | (b)     | 1,866 bar, 303 m/s | 2,482 bar, 329 m/s | 2,542 bar, 332 m/s | 2,575 bar, 334 m/s | 2,574 bar, 336 m/s |
| 9 mm Luger | (c)     | 1,894 bar, 305 m/s | 1,894 bar, 305 m/s | 1,894 bar, 305 m/s | 1,894 bar, 305 m/s | 1,894 bar, 305 m/s |

Today's runs give the workbench's figures of the model page (4,160 and 1,866 bar). On the record law (a) equals today at every jump. (b) raises the peak by 12 % (308 Win.) and 33 % (9 mm Luger) at 0.5 mm, most of its effect in the first half millimetre. (c) raises it by 3.1 % and 1.5 % at every jump, since the seating depth, not the jump, sets it. Each variant refits the burn coefficients in the measurement, which moves these numbers back toward the printed velocities.

Held-out totals: pending; the owner runs the command on the load rows that are not in the repository. No seating-ladder rows of measured pressure are in the repository.

## Result

No change yet: no command, the API or the app calls the variants. The held-out totals decide which one, if any, replaces today's free run in `boreResistance` or `rampAtJump`.

## Data basis

Analytic for the reference runs: catalogue records, no measurement. Measured for the held-out totals: load rows that are not in the repository, aggregates only, once the owner's run is in.

## Where in the app

- `apps/cli/src/free-run.ts`, the variants.
- `apps/cli/src/evaluate.ts`, `loadOf`, which lays a variant over the load of a row.
- `apps/cli/scripts/free-run.mts`, the measurement.
- `packages/ballistics/src/interior/bore-resistance.ts`, the record law; `apps/web/src/lib/interior-request.ts`, `rampAtJump`.

## Confidence

Low: no held-out number yet, and the reference runs show the size of each variant at record burn coefficients only. (b) and (c) rest on choices without a source (the held pressure, the neck stress and contact length), and the jump of a row is a nominal one.
