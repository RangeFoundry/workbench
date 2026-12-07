---

title: Hit probability with a muzzle speed spread
description: Whether adding the height spread from the muzzle speed, and removing it from the reference group before the linear scaling, matches a seeded simulation of impact heights at 100 to 1000 m.
---

# Hit probability with a muzzle speed spread

## Question

Hit probability (`hit-probability.md`): does a vertical part $S_v\,\sigma_v$ from the muzzle speed spread, with the part already in the reference group taken out before the linear scaling, match the simulated vertical spread at 100 to 1000 m where scaling the whole group linearly does not?

## Method

Accept rule, decided before any run: build when the term agrees with the simulation within 5 percent at every distance of every load and the linear baseline does not (at some distance), and when the term is at least 5 percent of the vertical standard deviation at some distance for a speed standard deviation of 3 m/s or more. Otherwise document the size per distance under Limits and build nothing.

Synthetic inputs, fixed before the run, no measured load. Shot: 11.3 g, 7.82 mm, G7 ballistic coefficient as listed, sight 50 mm above the bore, standard sea-level atmosphere, no Coriolis, zero at 100 m. The bore angles come from `zeroAngles` once at the nominal speed and are passed unchanged to every other run, so a changed speed does not re-zero the shot.

| Load | Muzzle speed, m/s | G7 coefficient, lb/in² | Speed SD, m/s |
| ---- | ----------------- | ---------------------- | ------------- |
| 1    | 900               | 0.27                   | 3             |
| 2    | 800               | 0.22                   | 5             |
| 3    | 850               | 0.30                   | 8             |
| 4    | 700               | 0.20                   | 10            |
| 5    | 950               | 0.35                   | 12            |

Distances 100, 200, ..., 1000 m (the range of the issue; the distance limit of the web form was not checked, unverified). Reference distance $D_0 = 100$ m. The velocity-independent vertical dispersion is 6 mm at $D_0$ (0.06 mrad) and grows linearly with the distance; a second case uses 20 mm (0.2 mrad).

Simulation: 5000 shots per load from a fixed seed (mulberry32), each with a normally drawn muzzle speed and one trajectory run, plus a normal draw of the velocity-independent part. The simulated value is the standard deviation of the heights at each distance (sampling error about $1/\sqrt{2N} = 1$ percent). The group a shooter measures at $D_0$ is the simulated one, with its speed part inside. The model gets that group, $S_v$ from one extra run at the speed plus 1 m/s, and the speed SD, and returns the vertical SD at each distance. The linear baseline scales the same group by $D/D_0$.

Run: `node packages/ballistics/scripts/hit-probability-velocity.mts` (seeds fixed in the script).

## Formulas

The group's vertical standard deviation at $D_0$ is $\sigma_{g,y}$. To first order the height changes by $S_v\,\delta v$ for a speed change $\delta v$, so the speed part is $S_v\sigma_v$ (propagation of error, [NIST/SEMATECH](../bibliography.md#nist-sematech), 4.1.1, section number unverified). The velocity-independent part scales with the distance and the speed part is taken from the trajectory:

$$
\sigma_y(D) = \sqrt{\left(\sigma_{g,y}^2 - \left(S_{v,0}\sigma_v\right)^2\right)\left(\frac{D}{D_0}\right)^2 + \left(S_v(D)\,\sigma_v\right)^2}
$$

The linear baseline is $\sigma_{g,y}\,D/D_0$. For a flight in vacuum the height change per unit speed is $g t^2 / v$ with $t$ the time of flight, which grows as the square of the distance at constant speed; drag makes it grow faster (first-order argument, no source).

## Numbers

Velocity-independent SD 6 mm at 100 m. Speed part and its share of the model's vertical SD, simulated SD, model error and linear baseline error, at four of the ten distances:

| Load | Distance, m | Speed part, mm | Share  | Simulated, mm | Model error | Linear error |
| ---- | ----------- | -------------- | ------ | ------------- | ----------- | ------------ |
| 1    | 100         | 0.43           | 7.1 %  | 6.04          | 0.00 %      | 0.00 %       |
| 1    | 300         | 4.34           | 23.3 % | 18.66         | -0.36 %     | -2.9 %       |
| 1    | 600         | 21.21          | 50.6 % | 42.42         | -1.19 %     | -14.6 %      |
| 1    | 1000        | 81.66          | 80.5 % | 103.83        | -2.26 %     | -41.8 %      |
| 2    | 100         | 1.03           | 16.8 % | 6.12          | 0.00 %      | 0.00 %       |
| 2    | 300         | 10.82          | 51.4 % | 21.01         | +0.31 %     | -12.7 %      |
| 2    | 600         | 57.28          | 84.6 % | 67.56         | +0.26 %     | -45.7 %      |
| 2    | 1000        | 245.23         | 97.1 % | 252.49        | +0.02 %     | -75.8 %      |
| 3    | 100         | 1.34           | 21.6 % | 6.21          | 0.00 %      | 0.00 %       |
| 3    | 300         | 13.50          | 59.6 % | 22.56         | +0.38 %     | -17.4 %      |
| 3    | 600         | 64.72          | 87.2 % | 73.99         | +0.34 %     | -49.7 %      |
| 3    | 1000        | 240.67         | 97.0 % | 248.00        | +0.07 %     | -75.0 %      |
| 4    | 100         | 3.10           | 46.3 % | 6.69          | 0.00 %      | 0.00 %       |
| 4    | 300         | 33.69          | 88.4 % | 38.16         | -0.16 %     | -47.4 %      |
| 4    | 600         | 192.95         | 98.3 % | 196.80        | -0.30 %     | -79.6 %      |
| 4    | 1000        | 699.38         | 99.6 % | 702.03        | -0.02 %     | -90.5 %      |
| 5    | 100         | 1.43           | 23.6 % | 6.08          | 0.00 %      | 0.00 %       |
| 5    | 300         | 14.11          | 62.3 % | 22.66         | -0.04 %     | -19.5 %      |
| 5    | 600         | 65.33          | 87.9 % | 74.32         | +0.01 %     | -50.9 %      |
| 5    | 1000        | 225.72         | 96.7 % | 233.17        | +0.07 %     | -73.9 %      |

Over all ten distances and five loads the largest model error is 2.26 percent (load 1) and the largest linear error 90.5 percent (load 4). The speed part is 7.1 to 99.6 percent of the vertical SD, 7.1 percent at 100 m for the 3 m/s load.

With 20 mm of velocity-independent SD at 100 m the largest model error is 0.85 percent and the largest linear error 72.5 percent; the share is 2.1 to 96.2 percent. For load 1 (3 m/s) it is 2.1 percent at 100 m and 37.7 percent at 1000 m, and the linear baseline is off by 8.1 percent there, only just beyond the 5 percent line.

## Result

Improved. Adopted: the term is within 5 percent everywhere (largest 2.3 percent), the linear baseline is not (up to 90 percent), and the share is at least 7 percent at 100 m for 3 m/s with the 6 mm group. `pointDispersion` takes an optional speed spread (`sd`, `verticalPerSpeed`, `referenceVerticalPerSpeed`); empty means none and the result is unchanged. A speed part at $D_0$ that reaches the group's vertical SD is refused. Equation, assumption and Limits (height only, spin drift not varied) on the [model page](../models/hit-probability.md).

Web wiring, not built (at most ten lines): the optional field "Muzzle speed SD" in the hit-probability form, prefilled from the standard deviation of the chronograph session of the selected load (`apps/web/src/lib/string-stats.ts`) and empty meaning zero. `impactSensitivity` takes a second trajectory run with the speed plus 1 m/s at the same bore angles (`verticalPerSpeed` at each table range, `referenceVerticalPerSpeed` at the group's distance). The dispersion breakdown shows the speed part next to wind and range. The input of the group and the speed SD that make the subtraction non-positive show the refusal text.

## Data basis

Analytic: synthetic loads and a seeded simulation. Every number is a simulation, not a statement about a real load.

## Where in the app

- `packages/shot-groups/src/hit-probability.ts` (`pointDispersion`)
- [Hit probability](../models/hit-probability.md)

## Confidence

High for the first-order term against the simulation it is built from (the agreement is 2.3 percent against a 1 percent sampling error; the 2.3 percent is load 1, whose 5000 drawn speeds have a standard deviation 2.3 percent above the set one); medium for the share figures, which depend on the chosen 6 mm and 20 mm velocity-independent dispersion.
