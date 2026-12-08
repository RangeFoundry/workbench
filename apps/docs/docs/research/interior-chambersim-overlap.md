---

title: Overlap of the catalog and the ChamberSim Reloaded set
description: How many bullets and powders of the ChamberSim Reloaded set match a catalog record, how far their values differ, how many the source marks as estimates, and whether the set carries load-table rows for a powder refit.
---

# Overlap of the catalog and the ChamberSim Reloaded set

## Question

Interior model data ([powder fit](../models/interior-powder-fit.md)): how far does the [ChamberSim Reloaded set](../data/catalog-sources.md) overlap the catalog, how far do the shared values differ, and does it carry published load-table rows a powder refit could use?

## Method

Converter run: `pnpm --filter @rangefoundry/tools run data-set:chambersim` at the pinned source commit `ee01449d15372f2739db7c93fa4b3289e06dd597` (2026-12-03). It reported no change against the committed set (3148 bullets, 279 powders, 0 errors). Overlap: `pnpm --filter @rangefoundry/tools run data-set:chambersim:overlap`, which reads the converted set and the catalog records.

Matching rule, set before the first run:

- Bullet: the same manufacturer id, and the catalog's product number as whole words of the set's name (`VLD Target 30410` matches Berger `30410`), else the same name in letters and digits. A set record with two matches counts as ambiguous and is left out.
- Powder: the same manufacturer id and the same name in letters and digits, with the set's lot suffix left out (`Titegroup (shotshell)` matches `Titegroup`). Several lots can match one catalog powder.
- Reported apart, not compared: set bullets whose name carries the product number with one letter B, C or T after it. Hornady and Sierra use such suffixes for other box sizes (unverified).

Tolerances, set before the first run: diameter 0.02 mm, mass 0.1 gr (0.0065 g), length and boat-tail length 0.1 mm, G1 and G7 coefficient 0.005, gamma 0.01, solid and bulk density 0.02 g/cm³. Each is above the rounding of both sides. A value counts as an estimate when the set's record marks it as one: a bullet's `computed` source for `length` or `base`, a powder's note that lists `k`, `pc` or `pcd` among the values that are "not published and therefore only typical or chosen", and only where the set has no bulk density from the maker's guide.

The source repository was read at the same commit: its tree, `data/README.md`, `data/LICENSE.md`, the root `LICENSE`, `scripts/data/loaddata/README.md`, the fit summaries `scripts/data/loaddata/*_fits.csv` and `data/measurements/*.csv`.

## Formulas

Difference: set value minus catalog value, in catalog units. Burn rate: the set's Ba (ChamberSim's burn law) and the catalog's fitted vivacity (M3, [powder fit](../models/interior-powder-fit.md)) belong to different laws, so only their order is compared, with Spearman's rank correlation (ties at their mean rank).

## Numbers

Bullets: 3148 in the set, 1684 in the catalog, 1261 set bullets of a maker the catalog has bullets of. 617 set bullets match 617 catalog bullets, none ambiguous. The suffix rule adds 37 set bullets; 19 of them reach a catalog bullet no exact match covers.

| maker            | set | catalog | matched |
| ---------------- | --: | ------: | ------: |
| Hornady          | 362 |     314 |     287 |
| Sierra           | 244 |     240 |     221 |
| Sellier & Bellot | 105 |     105 |     105 |
| Berger           | 122 |       2 |       2 |
| Nosler           | 214 |       1 |       1 |
| Lapua            | 150 |       1 |       1 |
| Sako             |  53 |      23 |       0 |
| Cutting Edge     |  10 |     354 |       0 |
| Missouri         |   1 |     195 |       0 |
| Hammer, Lehigh   |   0 |     449 |       0 |

Sako's set names carry no product number. Of the 617 matches, 276 are bullets a ChamberSim Reloaded user checked against a real one.

| bullet field     | matches with a set value | estimated by the source | compared | beyond tolerance | largest differences (set minus catalog)                                 |
| ---------------- | -----------------------: | ----------------------: | -------: | ---------------: | ----------------------------------------------------------------------- |
| diameter         |                      617 |                       0 |      617 |        5 (0.8 %) | Sierra 5350 and 5400 +0.250 mm, 2755 +0.073 mm, 1100 and 1110 +0.026 mm |
| mass             |                      617 |                       0 |      617 |        1 (0.2 %) | Lapua GB422 -0.029 g                                                    |
| length           |                      617 |                     120 |        3 |                0 | none                                                                    |
| boat-tail length |                       82 |                       0 |        2 |                0 | none                                                                    |
| G1 coefficient   |                      290 |                       0 |      107 |        2 (1.9 %) | Hornady 25412 and 35571 -0.020                                          |
| G7 coefficient   |                       53 |                       0 |       50 |                0 | none                                                                    |

Only 3 matched catalog bullets have a length, so the set's lengths are new values for the other 614, not checked ones. The source marks 120 of its 617 matched lengths as estimated. Sierra 5350 and 5400: the catalog has 12.70 mm (.500), the set 12.95 mm (.510). Lapua GB422: the catalog has the maker's 10.85 g, the set 167 gr (10.82 g).

Powders: 279 in the set, 246 in the catalog. 222 set powders match 206 catalog powders, none ambiguous; the extra 16 are lots such as shotshell entries. 43 of the matches have a bulk density from the maker's guide in the set.

| powder field  | matches with a set value | estimated by the source | compared | beyond tolerance | of those estimated | largest differences (set minus catalog)                                            |
| ------------- | -----------------------: | ----------------------: | -------: | ---------------: | -----------------: | ---------------------------------------------------------------------------------- |
| gamma         |                      222 |                     200 |      205 |      98 (47.8 %) |                 89 | +0.020 (Accurate 1680, 2200, 2230, 2460, 2520 and others)                          |
| solid density |                      222 |                     200 |      205 |                0 |                  0 | none                                                                               |
| bulk density  |                      222 |                     162 |       61 |      27 (44.3 %) |                 18 | Reload Swiss RS14 +0.580, Hodgdon HP-38 +0.200, Titegroup (shotshell) -0.114 g/cm³ |

Burn rate: Spearman's rank correlation of the set's Ba and the catalog's vivacity over 205 matches with both: 0.949.

Load-table rows: the source ships none. Its records hold the fitted values alone. 244 of the 279 powder notes name the rows a fit used, 48162 published loads in all, mostly start and maximum loads. The rows themselves stay in a git-ignored folder: `scripts/data/loaddata/README.md` calls the manufacturers' publications "not ours to redistribute". The repository ships the extraction scripts and per-powder fit summaries (row count, Ba, velocity and pressure error), under the root license GPL-3.0, not the CC BY-SA 4.0 of `data/`. Of the 198 notes that give a pressure error, the median is 18 % rms. Apart from them, `data/measurements/` (CC BY-SA 4.0) holds 29 measured loads of four sources (proof houses, a test lab, own chronograph strings), 12 of them with a pressure. The converter does not read them.

For comparison, the catalog fits 223 powders on 25401 rows of its own, from the makers' tables of the same families the set cites (Hodgdon, Western, Vihtavuori, Alliant, ADI, Vectan, Lovex, Reload Swiss, RWS).

## Result

no change. Not adopted: no powder refit on the set's rows, because the set has no rows; its fitted Ba repeats the order of the catalog's own fits (rank correlation 0.949) from largely the same makers' tables. The bullet overlap agrees within tolerance on 99 % of the compared diameters, masses and coefficients. The set's own values add lengths to matched catalog bullets that have none, 120 of them estimated. Its powder gamma, solid density and most bulk densities are chosen values, not published ones.

Recommendation: do not refit powders on this set (confidence high). The held-out split and the charge-elasticity metric have nothing of the set's to judge. The 29 measured loads of `data/measurements/` could serve as a small outside check of the interior model, not as fit data (confidence medium: 29 loads of 12 powders, 21 of them with a Vihtavuori powder).

## Data basis

public. The converted set and the catalog records in the repository, and the ChamberSim Reloaded repository at commit `ee01449d15372f2739db7c93fa4b3289e06dd597` (https://github.com/Schildkroet/ChamberSim-Reloaded/tree/ee01449d15372f2739db7c93fa4b3289e06dd597).

## Where in the app

`tools/src/data-sets/chambersim/overlap.ts`, `tools/src/data-sets/chambersim/convert.ts`, `packages/catalog/sets/chambersim-reloaded/set.json`, [powder fit](../models/interior-powder-fit.md), [catalog sources](../data/catalog-sources.md).

## Confidence

high for the counts and the missing rows, which the run and the source tree show; medium for the matching rule, which misses names without a product number (Sako) and other product numbers (98 Hornady and Sierra set bullets, of which the suffix rule pairs 37).
