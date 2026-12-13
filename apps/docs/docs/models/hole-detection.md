---

title: Hole detection
description: Bullet hole proposals on a target photo from a color axis, a multi-scale blob detector, a top-hat shape test and a count per connected part.
---

# Hole detection

Proposes bullet holes on a target photo, inside a region or on the paper of the printed target found on the photo:

1. A color axis separates the color seen through a hole from its surroundings.
2. A scale-normalized Hessian detector finds blobs on the projection onto that axis, at scales tied to the expected hole diameter.
3. A top-hat against a morphological opening gives the hole shape. Three tests keep the real peaks.
4. Each connected part of the hole mask counts as many shots as it holds peaks.

Detection starts when a photo is added to the sheet: the target search, then the run on the target found, with no question on the way. Every hole the run finds becomes a shot at once. A row of chips above the photo shows the result: Target, Caliber, Distance and Shots, each opening a menu that changes it. A chip names where its value came from unless the user set it, and a guessed value is amber:

- Target: one sure target sets the scale, the center and the ring scoring (detected). Else the best of the targets that fit, with the black edge and at least three rings matched, is applied and marked guessed. A target with fewer matched rings is never applied by itself: sized on the black edge alone, it gives a scale off by any factor. With no target that fits, a known-size reference object lying on the sheet gives the scale (Euro coin, ISO/IEC 7810 ID-1 bank or ID card, catalogue cartridge or case matched to the caliber, or a metric mm ruler; the chip shows its source such as `Scale 1 € coin` and marks unsure types guessed with one-tap choices). Without a reference object, the paper's outline gives the scale, with no ring scoring (scale from the paper). Its longer side is that of the sheet size of the group's target record, else of the best-ranked target when it matched at least three rings and no other target ties it, else A4 (297 mm). A photo whose paper outline covers 98 percent of it or more shows no paper edge. There the classical detector first runs at the paper's guess, since it measures each hole: the median diameter of at least two sure holes over the run's hole size (the caliber's bullet diameter, else the guessed size) gives the next scale, until it moves less than 5 percent or after three runs (scale from the holes, with a warning). A run measures holes far off the size it looks for only roughly, so a close-up far from the guess takes several. The run then repeats at that scale.
- Caliber: a typed hole size, else the one size of the target's caliber classes (discipline), else the learned, bullet or marker size, else the size last chosen in this browser (last used), else 0.7 of 7.62 mm (guessed). A guessed or remembered size stores no hole diameter on the shots. Another hole size runs the detection again; another target, caliber of the same size or distance only scores again.
- Shots: the count and how many things are left to check (unsure holes, areas to place by hand, photo quality notes). Its menu runs the detection again, which replaces the shots found before and keeps the ones placed by hand.

A hole found below the sure tier is a shot like the others, with an amber mark on the photo. A tap or Enter on the mark removes its shot (the mark turns dashed and struck through), and another counts it again. The marks are editor state, not stored: they last until the sheet is opened again, or until "Checked: clear the amber marks" in the Shots menu. After a run the status line shows its result for 8 s (shots found, unsure ones, areas to place by hand), then the hint of Add mode: a run from Move or Delete mode switches to Add mode, so a tap on the photo adds a missed hole. A photo below the minimum quality is detected as any other; its problems are listed in the Shots menu (Photo quality).

The code is in `packages/target-recognition/src/hole-detection.ts` and `apps/web/src/lib/hole-proposals.ts`. The web app's worker runs the detector through the inference port, `packages/target-recognition/src/inference-port.ts` (`holeDetector`), which takes an RGBA image buffer (`packages/target-recognition/src/image.ts`).

Cancelling detection, changing the photo, sheet or group, or rotating the photo invalidates pending photo and target reads. Their results and errors cannot start a worker, apply a target or change the detection status.

## Actions from photo to scored group

An action is a file choice, a click, or a value typed and entered. A decision is what only the user can give or confirm. The counts run from choosing the photo to the shots of a rendered target found for sure, on `/groups`.

| Hole size                                       | Actions             | Decisions |
| ----------------------------------------------- | ------------------- | --------- |
| Known (bullet or marker)                        | 1: choose the photo | none      |
| From the target (its caliber classes' one size) | 1: choose the photo | none      |

Each unsure hole adds one tap where the user removes its shot. A guessed target or hole size adds the change in its chip's menu. The counts are asserted in `apps/e2e/tests/web/groups-face.spec.ts` (the known hole size test and the test of the target's caliber), and at 390 px with one unsure hole in the phone test.

## Quality bar

For face search and hole detection on a set of photos with reference holes:

- Usable photo: a photo with no bad-level problem (Photo quality). Photos held by one are counted per set as held and reported beside the corrections.
- Matching: a proposal at or above the confidence tier matches a reference hole when the two lie within half a hole diameter, one to one, nearest pairs first. Found: a matched proposal. False: a proposal without a reference hole. Missed: a reference hole without a proposal.
- Corrections per usable photo: the adds, moves and deletes that turn the proposals into the reference holes, $\max(n_\mathrm{false}, n_\mathrm{missed})$, since a false hole paired with a missed one is one move.
- Face search per set: right first choice, wrong first choice, found but not first, not found, each split by whether the first choice is sure. A sure wrong first choice is the worst case.
- Statistics: the median and the 90th percentile of the corrections. A 90th percentile needs 20 or more usable photos in the set; below that the maximum is given with the set size.

The default bar: a median of 1 correction or fewer, a 90th percentile of 3 or fewer, the right first choice on 90 % of usable photos and a wrong one on 2 % or fewer. On the sealed holdout of real target photos the measured corrections miss them in two looks, and the face-search rates were not measured there ([Hole detection tuning candidates](../research/hole-detection-tuning-candidates.md)). Meeting the bar never means that a photo is good or a detection right. The classical detector (`holeDetector`) misses the default bar and ships as known-weak: it stays until a learned model meets an accuracy bar that is not measured yet.

Reference holes are labeled one file per labeler in the format of `packages/target-recognition/src/label-set.ts` (`labelSet`): per photo its hash, source, license, author, shooting session, kind, usable and complete, the visible hole diameter in px and the hole centers, each hole with an uncertain flag. `packages/target-recognition/scripts/label-studio.mts` converts a Label Studio export into it, and `packages/target-recognition/scripts/label-agreement.mts` prints how far two labelers disagree in the statistics above, over the photos both mark usable and complete.

A learned model file comes with a manifest in the format of `packages/target-recognition/src/model-manifest.ts` (`modelManifest`): the model id and version; the file's path relative to the app's base path, SHA-256 and size; the runtime package, its exact version and WASM folder (relative likewise); the ONNX opset; the input and output contracts; the model license; the training photos as counts per data class (own, third-party, synthetic) and per target kind, with no photo or source listed; the synthetic and holdout corrections in the statistics above; and the largest output difference between PyTorch and ONNX Runtime.

Code: `packages/target-recognition/src/hole-matching.ts`, `matchHoles`, `corrections`, `correctionStats`.

### Accuracy gate

`packages/target-recognition/scripts/holdout-gate.mts` scores the classical and the learned detector on a sealed holdout against the hole bar. It runs locally, never in CI, and reads only the photos its label set lists:

```sh
node scripts/holdout-gate.mts freeze --photos <photo folder> --labels <label set> --freeze <freeze file>
node scripts/holdout-gate.mts score --photos <photo folder> --labels <label set> --freeze <freeze file> --model <model.onnx> --manifest <manifest.json>
```

1. `freeze`, before any model runs on the photos, writes the SHA-256 of the label set file and of every photo it lists. It refuses to overwrite a freeze file.
2. `score` stops with an error, before it scores, when the freeze file is missing, a hash differs from it, a photo differs from its label's hash or size, or the model file differs from its manifest's hash. It then counts the look in `.gate-looks` in the photo folder.
3. Each usable, complete photo is read with its EXIF rotation. Each detector runs twice on the whole photo (auto run):
   - The label-size run takes the label's visible hole diameter as the hole size and passes no face.
   - The automatic run takes the target, the scale and the hole size as the app finds them on a new sheet: the face search over the catalog's target faces (`packages/catalog/records/target-faces`), the reference object, else the paper as the best-ranked face's sheet or A4 (`packages/target-recognition/src/target-source.ts`, `searchFaceAndObject` and `bestTarget`), with `fallbackHole` as the hole size and no catalogue cartridge. Without a paper edge the classical detector's runs from the paper's guess on give the scale from the holes (`sizeByHoles`), as in the app. It passes the face when one fits. A run the detector rejects for its input, such as a hole under 4 px at the found scale, counts as refused and gives no marks. So does a sizing run that rejects its input: the app then ends with an error and runs no detection.

   The sure proposals (confidence 0.5 or more) are matched to the label's holes, and the corrections per photo give the statistics above, overall and per kind.
4. A detector meets the hole bar (RangeFoundry/workbench#58) on a run when it meets each part:
   - the precision of its sure marks 0.95 or more,
   - its recall over all holes 0.90 or more,
   - its recall on touching holes 0.75 or more,
   - the overall median of its corrections 1 or fewer,
   - their 90th percentile 3 or fewer (below 20 photos, the maximum).

   A part without its figure, such as the touching recall without touching holes, is neither met nor missed; the bar is then open unless another part misses it. The reference is one labeler's marks, so no labeler agreement widens the bar.

It prints the look number, the photo counts (listed, unusable, usable but incomplete), the hole bar and, for each run, each detector's statistics, overall and per kind, and each part of the hole bar with its figure and whether it is met, with no file name, hash or per-photo figure. Next to the corrections it prints the precision of the sure marks, their recall and their recall per hole spacing: touching (the nearest other hole's center under one visible hole diameter away), close (one to two diameters) or isolated. For the automatic run it prints the share of photos per source of the first chip (`detected`, `guessed`, `object`, `object-guessed`, `paper`, `holes`, or `none`) and the target-applied rate: the share that ends on `detected` (one sure face fit with fewer than two alike faces) or `object` (a sure reference object). A guessed face, a guessed object, the paper scale and the holes scale do not count, since the app marks their chip with a warning. Two figures measure the goal of scoring real photos:

- The ring score share: of the scored photos whose label kind is `printed` (the ring targets, `RING_KINDS`; a `reactive` face need not have scoring rings), the share whose automatic path ends on `detected`, so the app scores the rings without a question. It is null without such a photo.
- The false shots outside the scoring area, per detector: the sure marks of the automatic run that lie outside the found face's outer ring, grown by half of `fallbackHole`, and match no labeled hole. Only a run with a face (`detected` or `guessed`) has a scoring area.

A kind with fewer than 20 scored photos gives only its photo count; an error names a photo by its position in the label set. The learned detector runs on `onnxruntime-web` in Node on one thread. The look counter counts the looks at the holdout and refuses none; the model's threshold comes from the validation split.

`packages/target-recognition/test/decode-parity.test.ts` checks that the decoder finds the peaks of the training project's scoring (`training/hole-model`, `find`) within 1 px on one photo and model of `test/fixtures/decode-parity/make.py`. The scoring places a peak half a working pixel up and left of the decoder's cell center.

## Equations

### Working image

The expected hole diameter in photo pixels is the bullet diameter (or a typed or learned hole size) times the local photo scale and the visible-hole factor $h$:

$$
D_\mathrm{px} = d_b \, k_\mathrm{px}\, h
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `validateInput` (`holePx`), `prepare`.

The region with a margin of $3 D_\mathrm{px}$ is averaged over square blocks of $b$ pixels, so a hole is about 16 working pixels across and the working image holds at most $2 \times 10^6$ pixels:

$$
b = \max\left(1,\, \operatorname{round}\frac{D_\mathrm{px}}{16},\, \left\lceil \sqrt{\frac{W H}{2 \times 10^6}} \right\rceil\right), \qquad D = \frac{D_\mathrm{px}}{b} \ge 4
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `workBlockSize`, `WORK_DIAMETER`, `MAX_WORK_PIXELS`.

Each block holds the logarithm of its mean color per channel $c \in \{R, G, B\}$:

$$
F_c = \ln(\bar I_c + 8)
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `prepare`, `blockAverageLogRgb`.

The local photo scale is the mean photo length of 1 mm along the target $x$ and $y$ axes at the middle of the region, so a perspective calibration gives the scale near the holes:

$$
k_\mathrm{px} = 1000 \cdot \frac{\lvert T(q + e_x) - T(q) \rvert + \lvert T(q + e_y) - T(q) \rvert}{2}, \qquad \lvert e_x \rvert = \lvert e_y \rvert = 10^{-3}\ \text{m}
$$

Code: `apps/web/src/lib/hole-proposals.ts`, `localPxPerM`.

### Color axis

The axis is Fisher's linear discriminant of the hole against the ring around it, in log RGB. The hole color $\mu$ is the mean of the disc of radius $0.4 D$ at the picked hole ($0.28 D$ while the size is not known yet: $0.4$ times the smallest size $0.7 D$), or the logarithm of the backing color an earlier example hole stored. The surroundings are the pixels from $1.0 D$ to $2.4 D$ around the pick on the same kind of surface (black area or paper), or a sample of the region. With their per-channel median $m$ and covariance $\Sigma$ (regularized on the diagonal):

$$
w = \frac{(\Sigma + \epsilon I)^{-1} (\mu - m)}{\lVert (\Sigma + \epsilon I)^{-1} (\mu - m) \rVert}, \qquad \epsilon = \frac{0.02 \operatorname{tr}\Sigma}{3} + 10^{-5}
$$

Code: `packages/target-recognition/src/color-axis.ts`, `axisOf`, `fisherAxis`. `packages/target-recognition/src/hole-detection.ts`, `MIN_SEP`.

The axis is refused when the separation $\Delta = w^\top (\mu - m)$ is below 0.02 (scaled by the contrast setting) or when fewer than 30 surrounding pixels are sampled.

Each working pixel is projected onto the axis, with the surroundings at 64 and a hole as separated as the picked one at 192:

$$
P = \operatorname{clamp}\left(64 + 128\, \frac{w^\top F - w^\top m}{\Delta},\, 0,\, 255\right)
$$

Code: `packages/target-recognition/src/color-axis.ts`, `project`.

### Blob response

Three passes of a box filter of radius $r$ approximate a Gaussian of standard deviation

$$
\sigma = \sqrt{\frac{(2r + 1)^2 - 1}{4}}
$$

Code: `packages/target-recognition/src/blob-detector.ts`, `sigmaOf`, `radiiOf`.

The scales are $\sigma = f D$, with $f \in \{0.12, 0.17, 0.24, 0.34\}$ to find peaks plus $0.48$ to size holes, each realized by the nearest whole box radius of at least 1 (repeats dropped). The Hessian of the smoothed image $B$ comes from central differences. The scale-normalized response keeps blobs brighter than their surroundings in both directions. A ring line, with one eigenvalue near 0, gives none:

$$
\lambda_\mathrm{max} = \frac{L_{xx} + L_{yy}}{2} + \sqrt{\left(\frac{L_{xx} - L_{yy}}{2}\right)^2 + L_{xy}^2}, \qquad \mathcal{R} = \begin{cases} -\sigma^2 \lambda_\mathrm{max} & \lambda_\mathrm{max} \lt 0 \\ 0 & \text{otherwise} \end{cases}
$$

Code: `packages/target-recognition/src/blob-detector.ts`, `response`, `space`.

Peaks are local maxima over space of the largest response over the scales, one per $0.8 D$, placed to sub-pixel by a parabola through the neighbors. A disc of radius $\rho$ gives its strongest response at $\sigma = \rho / \sqrt 2$, so the hole diameter at a peak is

$$
D_\mathrm{hole} = 2\sqrt{2}\, \sigma^\ast
$$

Code: `packages/target-recognition/src/blob-detector.ts`, `peaksOf`, `sigmaAt`. `packages/target-recognition/src/hole-detection.ts`, `D_OVER_SIGMA`.

with $\sigma^\ast$ the scale of the strongest response, refined by a parabola in $\ln\sigma$ through the neighboring scales.

### Hole shape and tests

The top-hat is the projection blurred by a box of radius 1 ($P_\mathrm{s}$) minus its opening by a square of side about $2D$, computed on a copy shrunk by 2:

$$
\mathrm{hat} = P_\mathrm{s} - (P_\mathrm{s} \ominus Q) \oplus Q
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `pipeline` (`topHat`). `packages/target-recognition/src/raster-ops.ts`, `open`, `morph`, `minMax`.

with erosion $\ominus$ and dilation $\oplus$ by the square $Q$, each a running minimum or maximum with three comparisons per pixel whatever the size.

With the median response $r_5$ and the median top-hat contrast $c_5$ (mean over $0.25 D$) of the five strongest peaks, the hole mask and the tests on a peak are

$$
\mathrm{mask} = \mathrm{hat} \gt 0.35\, c_5, \qquad \mathcal{R} \ge \kappa\, r_5, \qquad \sqrt{\max_{0.3 D} \delta^2} \ge 0.2 D, \qquad \frac{A_\mathrm{mask}(0.5 D)}{A(0.5 D)} \ge 0.3
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `pipeline` (`testPeaks`, `threshold`, `standsOut`), `KEEP`, `INSCRIBED`, `FILL`, `HAT`, `FLOOR`. `packages/target-recognition/src/raster-ops.ts`, `distanceSquared`.

with:

- $\kappa = 0.35$ at the default contrast setting
- $\delta$ the inscribed radius: Euclidean distance of a mask pixel to the nearest pixel outside the mask
- the last ratio: filled share of the disc of radius $0.5 D$

Only peaks with a top-hat contrast of at least 40 count.

### Count per part

The kept peaks of one 8-connected part of the mask are its shots, each with the diameter of a disc of the part's area $A$ shared by its $k$ peaks. A part with more area than its peaks explain is print and is dropped:

$$
D_\mathrm{part} = \sqrt{\frac{4 A}{\pi k}}, \qquad D_\mathrm{part} \gt 3 D \Rightarrow \text{dropped}, \qquad \text{confidence} = \operatorname{clamp}\left(\frac{\mathcal{R}}{r_5}, 0, 1\right)
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `pipeline`, `shotsFromParts`, `MAX_PART`. `packages/target-recognition/src/raster-ops.ts`, `components`.

A part is also print when it is a filled area with holes of the other polarity in it. It must be thicker than holes: a disc of radius $0.92 D$ fits inside it (the distance to the nearest pixel off the mask exceeds $0.92 D$ somewhere). On the drawn test photos a single hole, or holes joined by ring lines, is about $0.5 D$ thick, a part of merged holes and ring lines up to $0.85 D$, and the filled square of the zero target $0.99 D$. And of the areas off the mask that it encloses (not reached by a fill from the edge of its bounding box), at least one is the size of a hole and none is larger. An area counts as the size of a hole when a disc of its area is $0.7 D$ to $1.4 D$ across, the hole sizes a run takes. Paper inside a printed ring line is far larger, so a hole joined to a ring line keeps its part. The thickness keeps the holes in the black area of a face, which ring lines join into a part that encloses hole-sized patches of the black area between them. This drops a filled black square with light holes shot into it, which the opening by $2 D$ cannot remove once the holes leave no room for the square $Q$. The seed runs of the detection without a picked hole keep such a part, so the run chosen does not change: a seed on a light hole of the square can find only the square on the coarse copy, while its run on the full working image finds the holes.

Code: `packages/target-recognition/src/hole-detection.ts`, `shotsFromParts`, `enclosesHoles`, `solved`, `THICK`, `SIZE_MIN`, `SIZE_MAX`.

A proposal with a confidence below 0.5 is unsure: it becomes a shot like a sure one, with an amber mark on the photo that removes the shot on a tap, and the Shots chip counts it as one to check. On the drawn test photos every true hole scores at least 0.63, so the tier loses none of them.

Code: `packages/target-recognition/src/confidence-tier.ts`, `MAYBE_BELOW`. `apps/web/src/lib/hole-proposals.ts`, `isMaybe`.

### Hole size

From a picked hole, the size is the hole diameter at the strongest wide-scale peak within $D$ of the pick, clamped to 0.7 to 1.4 of the expected size. The median diameter of the five strongest kept peaks then refines it once, when it differs by more than 12 %:

$$
D' = \operatorname{clamp}\left(\operatorname{median}_{5} D_\mathrm{hole},\, 0.7 D_0,\, 1.4 D_0\right)
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `estimateHoleSize`, `pickedSize`, `estimateSize`, `SIZE_MIN`, `SIZE_MAX`.

The expected hole size, first match:

$$
D_0 = \begin{cases} D_\mathrm{typed} & \text{typed} \\ \operatorname{median}(D_\mathrm{confirmed}) & \text{at least 3 confirmed holes} \\ d_b & \text{bullet known} \\ d_\mathrm{marker} & \text{otherwise} \end{cases}
$$

Code: `apps/web/src/lib/hole-proposals.ts`, `expectedHoleSize`, `MIN_HOLES_TO_LEARN_SIZE`.

The size an auto run measures takes the place of a typed size for later runs, except where a bullet or a marker gives the size: that nominal size and its source stay.

An accepted proposal that is the only shot of its part keeps its measured diameter:

$$
d_\mathrm{hole} = \frac{b\, D_\mathrm{part}}{k_\mathrm{px}}
$$

Code: `apps/web/src/lib/hole-proposals.ts`, `acceptProposals`.

### Caliber candidates

The Caliber menu offers the caliber classes of the group's discipline, the one its target event scores, as one button each; a group without a discipline offers the classes of every discipline on its target. Their order and the class preselected depend on where the hole size $D_0$ comes from.

A nominal size (a bullet or a marker) is compared with the classes' nominal diameters $d_c$. The class nearest to it comes first, with every class within the resolution of its diameter:

$$
|d_c - d_\mathrm{nearest}| < \Delta_d, \quad \Delta_d = 0.5\ \mathrm{mm}
$$

Code: `apps/web/src/lib/caliber-candidates.ts`, `caliberCandidates`, `HOLE_SIZE_RESOLUTION`.

Those classes share a hole size: a class of the user's firearms or loads (one of its cartridges) comes first among them. The other classes follow by $|d_c - D_0|$. The nearest class is preselected when no other shares its hole size, else none is.

A typed, learned or measured size is a hole in paper, which shows smaller than its bullet, so it preselects nothing. The classes it fits within the detector's band come first, the user's first among them, then by how near $D_0 / d_c$ is to 1:

$$
0.7\, d_c \le D_0 \le 1.4\, d_c
$$

Code: `apps/web/src/lib/caliber-candidates.ts`, `caliberCandidates`, `HOLE_BAND`.

Without a hole size the classes keep their order, the user's first, and none is preselected. Picking a class sets the hole size to its nominal diameter (one undo step) and the run follows; the Caliber chip names the class until the size changes another way. The class picked is not stored. The holes a run finds count in the statistics at once; an unsure one is removed with a tap on its amber mark.

### Strays

With four or more proposals, a proposal is dropped as print, stain or background when its nearest other proposal lies farther than four times the median of these nearest distances plus two hole diameters:

$$
\min_{j \ne i} \lvert p_i - p_j \rvert \gt 4\, \operatorname{median}_k \min_{j \ne k} \lvert p_k - p_j \rvert + 2 b D
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `dropStrays`, `toProposals`.

With a found target and no region drawn, the region is the paper, and a flier on it is a shot: no proposal is dropped as a stray. A drawn region keeps the stray rule.

### Print on the target

A mark within half a hole of the working image's edge leaves a run: a ring line or the sheet's edge meets the photo's edge there. With a found target, these marks are print and leave it too:

- a dark mark on the black area or a light one on the paper whose confidence is below 0.8;
- the marks where the ring numerals stand, when the run or the seed runs hold three or more there. They stand on the target's axes, between two ring lines, within $\min(6\ \text{mm}, 0.3 g)$ of an axis, with $g$ the ring spacing;
- the marks where the quarter marks of the black area stand, when three or more stand on different axes: on an axis within $0.5$ hole diameters of it and within one hole diameter of the black area's edge. The numerals' evidence from the other runs does not count for them.

A hole on a numeral or a quarter mark makes a larger part than the print beside it. Of the marks where one kind of print stands, a mark whose part has a disc diameter $D_\mathrm{part}$ (the part's area per peak, as in the count per part) above 1.2 times the lower median of those of the group but within $1.4 D$ is a hole and stays. A larger part is print that merged with a neighbor, and the others are print:

$$
1.2\, \operatorname{median}_\mathrm{low} D_\mathrm{part} \lt D_\mathrm{part} \le 1.4\, D \Rightarrow \text{kept}
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `printAmong`, `HOLE_ON_PRINT`, `SIZE_MAX`.

The target plane is found without a turn of its own, so the axes are turned by the angle $\phi$ from the nearest axis that most marks in the numeral rings share within 2 degrees (when those give none, the marks where the quarter marks stand), the axes repeating every quarter turn. It needs three marks at least, two of them at one radius (within 3 %) on two axes as the numerals of a ring stand, else it is 0:

$$
\phi = \arg\max_{\phi_i} \#\left\{ j : \left\lvert \phi_j - \phi_i \right\rvert_{\mathrm{mod}\ 90^\circ} \le 2^\circ \right\}
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `dropPrintMarks`, `numeralRoll`, `ROLL_SPREAD`, `polar`, `PRINT_CONFIDENCE`, `NUMERALS_MIN`. `packages/target-recognition/src/target-face.ts`, `faceLabel`, `QUARTER_WIDTH`, `QUARTER_REACH`.

With a found target and no marked region, a miss on the paper outside the target's outline stands alone, while printed text, numerals, tape, staples, the paper's edge and a paster much larger than a hole (the top-hat leaves its rim) make long parts or parts of several marks. A part whose kept peaks all lie there is a hole only when it holds one of them and is round: with $\lambda_1 \ge \lambda_2$ the eigenvalues of the covariance of its pixel coordinates, the axis ratio of that ellipse is at most $\sqrt{2}$, a round hole seen up to 45 degrees off square:

$$
k = 1, \qquad \sqrt{\lambda_1 / \lambda_2} \le \sqrt{2}
$$

Code: `packages/target-recognition/src/hole-detection.ts`, `dropBeyondPrint`, `axisRatio`, `ROUND`. The learned detector has no such rule.

### Target area

Without a marked region or a found target, the target is the convex hull of the largest light part of the photo. The luma of blocks of about 1/256 of the longer side is split at Otsu's threshold, the bin $t$ that maximizes the between-class variance:

$$
Y = 0.299 R + 0.587 G + 0.114 B, \qquad t = \arg\max_t\, \omega_0(t)\, \omega_1(t) \left(\mu_0(t) - \mu_1(t)\right)^2
$$

Code: `packages/target-recognition/src/target-paper.ts`, `paperOutline`, `otsu`, `luminance`, `convexHull`.

The whole photo is used when the light part covers less than a tenth of it or the class means differ by less than 40.

With a found target and no marked region, it is that hull with the target's black area, so a hole outside the outer ring is found and scores 0 (a miss). The target's part of it, its outer ring grown by half a hole, alone seeds the run and sets its strength and contrast references, so print on the paper does not. A hull that leaves more than 5 % of the black area out is the lit part of a sheet in a shadow: the outer ring grown by half a hole is the region then. So it is for a target that is one of several on the sheet (several groups, or a target with several bulls), so their holes stay out. A sheet placed whole by its bull searches the whole photo.

Code: `packages/target-recognition/src/hole-detection.ts`, `searchArea`, `leavesBlackOut`.

### Target

The target search runs on the whole photo before a detection (`findFace`) and gives the scale, the center and the target record:

1. Black area: the grey levels on a grid of about 500 pixels on the longer side are cut at nine thresholds between their 2nd and 98th percentile. Each compact grey component is filled and fitted by a robust ellipse through its outline. A component the photo's edge cuts is fitted to its outline inside the photo only, and is kept when half of the ellipse and its center lie in the photo. A candidate needs paper about it: at least 60 % of the points 1.1 to 1.3 times out from its ellipse that lie in the photo are lighter than its threshold, so a disc inside the black area bounded by a light ring line is no candidate.
2. Ring lines: Hessian ridges on a crop of up to 2.8 black radii, averaged so the black area is at most about 500 pixels across (a zoomed photo's thick lines stay lines), grouped by their radius relative to the black edge, one robust ellipse per group. When the black edge's ellipse is flatter than 0.9 (a sheet seen at a slant), the outer rings are not concentric with it on the photo and their relative radii run into each other: the conic pencil of the black edge and the ring farthest from it in radius (its ratio within 6 % of the mean radii's) maps the photo onto the target's plane, and the ridges are grouped again by their radius there.
3. Targets: a target record with `photoSearch: false` is skipped. With a known scale (a calibrated sheet gives the photo's pixels per mm, `pxPerMm`) a target is skipped when the pixels per mm its black diameter needs for the black area's long semi-axis differ from that scale by more than 20 % (`SCALE_TOLERANCE`): targets with the same ring ratios at another size drop out. The black edge is the target's black diameter, which fixes a scale $s$ per target. A ring found at radius $\rho_j$ matches the target ring $r_i$ when $\lvert s r_i / \rho_j - 1 \rvert \le 0.03$, closest pairs first. A target ring is expected when it lies between 0.15 and 2.9 black radii and half of its line falls inside the photo: outer rings cut off by the photo's edge or beyond an insert card do not count against a target. With $a_j$ the share of the ring's ellipse its line covers, $e_j$ that relative error, $n_\mathrm{miss}$ the target rings expected and not found and $n_\mathrm{extra}$ the rings found that match none:

$$
S = \sum_j \left(0.6 + 0.4\, a_j\right) \left(1 - \frac{e_j}{0.06}\right) - 0.3\, n_\mathrm{miss} - 0.1\, n_\mathrm{extra}
$$

Code: `packages/target-recognition/src/target-face.ts`, `matchFaces`, `scoreMatch`, `shareInFrame`.

4. Every target within 0.5 of the best score with at least 3 rings matched is offered. Targets whose rings the photo shows in the same ratios (an insert card shows rings shared by several targets) are a choice for the user. Without a known scale, so is every target that matches all the rings the best target matches, whatever its score: a larger target with outer rings the photo does not show scores lower for them. The editor lists these first, smallest first, each with its outer diameter.
5. The plane: the pair of matched ellipses farthest apart in radius gives the target plane by the conic pencil of two concentric circles, which removes the perspective. A plane whose ellipses do not rectify to circles of the target's radii within 1.5 % of the black radius (rms) drops its worst ring and tries again.
6. The sheet: on a target with `bulls`, the centers of every black area on the photo, mapped onto the plane, tell which bull was found. For each bull $b$, a black area at the distance of an offset $c_k - c_b$ to another bull (within a quarter of the black diameter) proposes the turn that lays the offset on it, up to 45 degrees either way. The bull whose turned offsets meet the most black areas is the one found; another bull that meets as many leaves the bull unknown, as does a photo with no other face on it. The turn and scale that lay the matched offsets on their black areas by least squares (two-dimensional Procrustes) turn the plane to the sheet's axes and correct its scale, which the one target's rings give within about 1 %. Each matched face then lies within 2.5 % of the black diameter of its black area and the scale changes by 5 % at most, else the proposal goes: a sheet turned about a quarter on the photo, whose faces nearly repeat, misses by more and leaves the bull unknown. On the drawn Z19 photos the right bull misses by 0.9 mm at most and a quarter turn by 7 mm or more. A target with fewer than two bulls has no bull found. On the drawn sheet photos every face lies within 1.5 mm of where the camera put it, up to 40 degrees of tilt (`sheetOf`, `bestTurn`, `pairsTurn`, `BULL_REACH`, `BULL_FIT`, `MAX_TURN`, `MAX_RESCALE`).

Without a known scale but with a hole size (a caliber or a typed size), when the targets that match the same rings differ in size by more than 40 %, the holes set the scale: the median diameter of the up to 5 strongest light blobs (at least half as strong as the strongest) inside the black area, its edge kept a hole away, over the hole size. The blobs are sought between 0.6 times the smallest and 1.2 times the largest hole size these targets give. The targets' hole sizes and the blobs measured are on the fit's scale, the mean over the tilt (the square root of the local area scale), while a known scale runs along the black area's long axis: the scale is turned to that axis by the ratio of the black area's semi-major axis over the target's black radius to the fit's scale. The search then runs again with that scale, and keeps its first result when no target fits it (`holeSize`).

Each ranked target carries a confidence: the share of right first choices among the first choices that matched as many rings, counted on real photos with the true target known (`confidenceOf`, `FIRST_CHOICES`). No such counts are in the repository yet, so the confidence is undefined and does not take part in the decision below. The photo tests print their right and wrong first choices by rings matched. On the rendered photos a wrong first choice is a ratio twin offered together with the right target, so these counts give no calibration.

One target with at least 4 rings matched and a score of 2.5 calibrates the sheet without a question. Otherwise the editor shows what was found and opens the scale step: the user chooses the target, types the black diameter or marks a ring of known size in Calibrate.

The active group takes the target for ring scoring, with the bull found (step 6) where there is one, and with the event the user chose, else the event of its discipline on this target, else the target's event at the group's distance: of the federation chosen for the Discipline list, else of the federation that publishes the target, else of the one federation that shoots the target there. Otherwise the group has no event and the Discipline list stays empty: no federation is guessed (`apps/web/src/lib/face-sheet.ts`, `calibrateSheetOnFace`).

Code: `packages/target-recognition/src/face-search.ts`, `findFace`, `holeSize`. `packages/target-recognition/src/target-face.ts`, `searchFaces`, `confidenceOf`, `ringLines`, `ringPlane`, `matchFaces`, `scoreMatch`, `shareInFrame`, `fitFace`, `placedOnSheet`, `TIE`, `SCALE_TOLERANCE`, `BLACK_PX`. `packages/target-recognition/src/face-image.ts`, `blackAreas`, `blobOf`, `shareInside`, `paperAround`. `packages/shot-groups/src/ellipse.ts`, `ransacEllipse`, `concentricPlane`. `packages/statistics/src/random.ts`, `seededUniforms`.

### Reference-object scale

When no target face fits the photo (or ratio twins need an independent scale), `findReferenceObject` looks for a known-size reference object lying flat on the target plane without any pretrained detector:

1. Foreground segmentation fits a linear per-channel RGB plane to the paper background, thresholds deviations above local noise, fills enclosed interiors and extracts connected components with their moments and boundary outlines (`packages/target-recognition/src/foreground-grid.ts`, `buildColorGrid`, `foregroundParts`).
2. Euro coins (`2 €` 25.75 mm, `1 €` 23.25 mm, `50 c` 24.25 mm, `20 c` 22.25 mm, `10 c` 19.75 mm, `5 c` 21.25 mm): coarse ellipses fitted by `ransacEllipse` are refined along 180 full-resolution radial rays. Paper-white-balanced core and ring chromaticity distinguishes bimetal (`2 €` silver rim / gold core, `1 €` gold rim / silver core) and copper (`5 c`) coins from Nordic gold (`50 c`, `20 c`, `10 c`), which stay marked guessed with all Euro coin choices precomputed for one-tap switching. The fitted ellipse's major axis gives the diameter under tilt and its circumscribed parallelogram calibrates the plane upright (`packages/target-recognition/src/coin-detection.ts`, `findCoin`).
3. Bank or ID card (ISO/IEC 7810 ID-1, 85.60 x 53.98 mm): a maximum-area quadrilateral on the component's convex hull initializes subpixel edge lines along all four sides (excluding rounded corners). The projective aspect ratio recovered from the four corners against the image principal point verifies the 1.5858 ID-1 ratio under tilt and yields a four-corner perspective rectangle (`packages/target-recognition/src/card-detection.ts`, `findCard`).
4. Catalogue cartridge or empty case lying flat: elongated metallic bodies matched against candidate catalogue cartridges (from the active caliber chip, load or user records via `apps/web/src/lib/reference-cartridges.ts`, `referenceCartridgesFor`) settle their symmetry axis, measure subpixel length and head/body diameter (`P1`/`R1`), test nose taper to separate empty cases (`L3`) from loaded cartridges (`L6`), and reject high-aspect or saturated non-standard items such as pens (`packages/target-recognition/src/cartridge-detection.ts`, `findCartridge`).
5. Metric mm ruler or tape: foreground strips and high-gradient tick ribbons are scanned in both dark-on-light and light-on-dark polarities, autocorrelation finds the harmonic tick pitch, subpixel peak tracking traces the graduation line and a strict 1/5/10 mm cadence check rejects imperial mod-4/mod-8 scales (`packages/target-recognition/src/ruler-detection.ts`, `findRuler`).

Code: `packages/target-recognition/src/reference-objects.ts`, `findReferenceObject`, `referenceObjectOnPhoto`. `packages/target-recognition/src/reference-types.ts`, `EURO_COINS`, `ID1_CARD`, `ellipseSquareCorners`, `orientedBoxCorners`, `rectangleScaleAtCentre`. `packages/target-recognition/src/foreground-grid.ts`, `buildColorGrid`, `foregroundParts`, `sampleRgb`, `paperScaleHint`. `packages/target-recognition/src/coin-detection.ts`, `findCoin`. `packages/target-recognition/src/card-detection.ts`, `findCard`. `packages/target-recognition/src/cartridge-detection.ts`, `findCartridge`. `packages/target-recognition/src/ruler-detection.ts`, `findRuler`. `apps/web/src/lib/face-sheet.ts`, `calibrateSheetOnObject`.

### Detection without a picked hole

1. The log luma is rescaled from its 0.5th to its 99.8th percentile in the region. Its four strongest blobs of each polarity each seed a color axis and a run.
2. A run is kept when it finds at least two shots of alike size: no more than a quarter of the sizes lie off their median by more than 35 %, and that median is at least half the expected hole size. Grain of the photo, on a dark target with dark holes the strongest light blobs, gives alike blobs far below that size, and runs of them agree with each other more than the holes' runs do.
3. The run whose shots the other runs find again most often (within $0.5 D$) is proposed, then run again on the full working image. The seed runs use a working image with holes of about 12 pixels (0.75 times 16).

Code: `packages/target-recognition/src/hole-detection.ts`, `autoDetect`, `runSeeds`, `SEED_MIN_SIZE`. `packages/target-recognition/src/color-axis.ts`, `rescale`, `logLuma`.

### Learned detector

`learnedDetector(manifest, run)` is an inference port around a model that turns a working image into a heatmap of hole centers. The caller passes the run function (tensor in, heatmap out), so the package does no I/O. It reads one heatmap channel at a stride $t$ that divides the size multiple $M$, and throws a `ModelContractError` for another manifest or for a heatmap of another size.

1. The region with a margin of $3 D_\mathrm{px}$ (no region: the paper's outline with the face's black area, as the classical detector) is resampled so the expected hole is the manifest's working hole diameter $D_m$: $w = \operatorname{round}(W D_m / D_\mathrm{px})$, $h$ likewise, each working pixel the mean of the photo area it covers. Channels are put in the manifest's order and scaled to its value range.
2. Width and height are padded to multiples of $M$ by repeating the last column and row.
3. A peak is a heatmap cell at or above the manifest's threshold that no 8-neighbor exceeds. The threshold is set on the validation photos, never on the holdout. A cell $(i, j)$ lies at $x = x_0 + (i + \tfrac{1}{2})\, t\, W / w - \tfrac{1}{2}$ photo pixels (rows likewise); a cell in the padding or a center outside the region gives no proposal.
4. A peak value $p$ maps onto the confidence scale so that the manifest's `sure` value $p_s$ lands on 0.5, the lower edge of the sure tier, and every peak below it stays a maybe:

$$
\text{confidence} = \begin{cases} 0.5\, p / p_s & p \lt p_s \\ 0.5 + 0.5\, (p - p_s) / (1 - p_s) & p \ge p_s \end{cases}
$$

Code: `packages/target-recognition/src/learned-detector.ts`, `learnedDetector`, `coverage`, `peaks`, `confidence`, `clustered`.

Proposals whose centers lie closer than $D_\mathrm{px}$, directly or through a chain, share a cluster id. Each proposal's diameter is $D_\mathrm{px}$; a working image over $2 \times 10^6$ pixels is refused.

### Model file

`hole-model` 0.1.0 is a heatmap net of 197,153 parameters, trained from random weights by `training/hole-model` and exported to ONNX opset 17. The file is `apps/web/public/models/hole-model-0.1.0.onnx` (792,640 bytes), licensed CC-BY-SA-4.0 and served under the site's base path (`basePath` of `apps/web/src/platform/build-env.ts`), at <https://rangefoundry.github.io/workbench/models/hole-model-0.1.0.onnx>; its manifest is `hole-model-0.1.0.json` beside it. The manifest's `url` and `wasmPaths` are relative to that base path. No script bundle holds it.

- Input: RGB in 0 to 1 with the expected hole at 16 px, width and height multiples of 16. Output: one heatmap channel at stride 2.
- Training photos: 3,000 synthetic and 638 real third-party target photos with unchecked labels. Target kinds are not counted for this model. `NOTICE` credits the third-party photos in aggregate.
- Threshold 0.45, the best F1 score on the validation photos. The `sure` value 0.60 is the lowest at which the sure holes keep a precision of 0.95 on the validation photos, there and at every higher value: 703 sure holes, precision 0.950 (0.920 to 0.974 over a 95 % photo bootstrap), recall 0.712 of all holes, 88 % of the right proposals sure. The validation labels are unchecked, so the value is fitted again on hand-checked validation photos when they exist.
- Validation, 136 real target photos with 938 holes: recall 0.904, precision 0.882, corrections median 0.5, 90th percentile 3.5, maximum 16.
- Test, 300 synthetic target photos with 1,476 holes: recall 0.731, precision 0.936, corrections median 1, 90th percentile 4, maximum 9.
- Largest output difference between PyTorch and ONNX Runtime: $2.7 \times 10^{-7}$.

The accuracy gate on the holdout photos has not run on this model, so its manifest has no holdout scores. The web app's detection runs this model by default (below).

### Learned detector in the app

The detection worker of the web app runs the learned detector through ONNX Runtime Web on single-thread WebAssembly (no WebGPU): threads need cross-origin isolation, which a static host does not send. Each detection run loads, under the edition's base path:

- the manifest `models/hole-model-0.1.0.json`;
- the model file at the manifest's `file.url`, refused when its size or SHA-256 differs from the manifest's `bytes` and `sha256`;
- the runtime's `ort-wasm-simd-threaded.mjs` and `ort-wasm-simd-threaded.wasm` from `onnxruntime-web/dist` of the version the app pins, in the manifest's `runtime.wasmPaths`. They are not in the repository: `scripts/model-runtime.mts` of the web app copies them from the installed package into `public/` at that path before `pnpm run dev` and `build`, and fails when the installed version is not the manifest's `runtime.version`.

The whole load has a limit of 60 s: the model and the runtime, 4.6 MB with gzip, take about 23 s over a 1.6 Mbit/s mobile link. When the manifest, the model or the runtime does not load, does not match or passes the limit, the worker logs the error to the console, the classical detector answers, and the Shots menu says so until the next run or another sheet, photo or group.

An example pick, and a later run with the example's polarity or backing color, runs the classical detector without loading the model: the learned detector reads none of them and measures no hole size, which the example sets. Without a region or a target face, the learned detector works on the paper's outline (`paperOutline`), as the classical detector does, and coarsens a working image past 2 million px to fit, down to a hole of 8 working px, the smallest hole the model is trained on. Below that the classical detector answers, without the fallback note, as it works down to a hole of 4 working px.

The model and the runtime load on demand and stay out of the script output, so without a network a run falls back to the classical detector unless the browser's HTTP cache still holds them: the app imports `onnxruntime-web/wasm` through an alias to the package's build that loads its WASM files from `wasmPaths`, and the build fails when its client output holds a `.wasm` or `.onnx` file other than the files copied from `public/models/`, the runtime's among them.

Code: `apps/web/src/lib/hole-model.ts`, `servedDetector`; `apps/web/src/lib/onnx-model.ts`, `openOnnxModel`.

### Photo quality

The target search also checks the photo, resized to 2000 px on its longer side, for what makes holes hard to find, and says what to change when retaking it. A problem has a level: fair (a note) or bad. A photo with a bad problem is below the minimum quality. The run goes on for every photo; each problem is a note in the Shots menu and counts as one thing to check on the Shots chip. The check never says that a photo is good or that a detection is right. Taking a photo that passes these checks: [Taking a photo the app can score](../photo-guide.md). Where the app has a docs site, the Photo panel links that page and each note links the rule of it that matches its problem (`guideRule`): framing and no edge found to One target, all of it; tilt to Straight from above; contrast, brightness, glare and uneven light to Even light; hole size to Close enough; sharpness to Steady.

With the black area found (ellipse axes $a \ge b$, center $c$), the measures are:

$$
\theta = \arccos\frac{b}{a}, \qquad s_\mathrm{in} = \frac{\text{area of the ellipse inside the photo}}{\text{area of the ellipse}}
$$

Code: `apps/web/src/lib/photo-quality.ts`, `photoQuality`. `packages/target-recognition/src/face-image.ts`, `shareInside`.

The paper level $P$ is the 75th percentile of the grey blocks in the ring from 1.12 to 1.4 radii of the ellipse, the black level $K$ the 20th percentile of the blocks inside 0.8 radii (a white zone inside the black area does not raise it), and the contrast is $P - K$. Without paper blocks in the frame (the black area fills it) there is no contrast. The grey blocks come from a grid of about 700 blocks on the longer side. Glare is the share of the ring's lit blocks (grey of 120 or more) that are saturated (250 or more), counted only while the median of the other lit blocks is at most 232, so a white scan is not glare. Uneven light is the spread of the median grey levels $m_j$ of the ring's four sides, left and right, above and below the center (three sides suffice), relative to the largest:

$$
u = \frac{\max_j m_j - \min_j m_j}{\max_j m_j}
$$

Code: `apps/web/src/lib/photo-quality.ts`, `sidesDifference`.

Sharpness is the width of the black area's edge in holes. On 120 rays along the ellipse's normals the grey profile across the edge is aligned at its steepest rise and averaged. With the grey step $\Delta g$ and the steepest rise $g'$ per px, the edge width is $w = \Delta g / g'$, and the measure is $w / D_\mathrm{px}$. Rays whose step is below 25 grey levels are left out, and no measure is given when fewer than a quarter of the rays remain. Without a fitted target the hole diameter in this ratio is taken as 6 % of the black area's mean diameter.

Without a black area, or where its edge gives no measure, the sharpness is read from the edges the photo has, whatever the pattern of the target. On a lattice of 3 px the 6000 points of strongest grey gradient are tried in that order. At each the grey profile along the gradient, over 0.75 hole diameters to each side, gives the same width $w$ when its two ends differ by at least 40 grey levels (the edge of a filled zone or of a hole); thin lines do not qualify. The median of up to 300 widths is divided by $D_\mathrm{px}$, with the hole taken as one eightieth of the longer side without a fitted target. No measure is given when fewer than 20 points qualify, so a photo of thin rings and no hole, or of no edge at all, gets none.

The hole diameter on the photo as taken is $D_\mathrm{px} / k$ for the resize factor $k$ (the target's scale times the bullet diameter, or the same 6 % without a fitted target). A photo with no black area found is judged by its brightness, by glare and uneven light counted over the whole photo, and by its size, none of which needs a black area. Brightness $B$ is the 95th percentile of the grey blocks of the whole photo. The light is the spread of the 90th percentile of each quarter of the photo (as $u$ above), given when at least three quarters have a 90th percentile of 120 or more, so a photo filled by a black zone has none.

| Problem                                        | Fair from                 | Bad from                                              | Message and fix                                                                                                                                        |
| ---------------------------------------------- | ------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tilt, with the black area at least 0.9 inside  | $\theta > 30^\circ$       | $55^\circ$                                            | "The target is photographed at a slant of about N degrees." Retake from straight above, with the camera parallel to the paper.                         |
| Framing, with no target selected or recognized | $s_\mathrm{in} < 0.9$     | $0.5$                                                 | "The black area of the target is cut off by the edge of the photo." Retake with the whole target and some paper around it in the frame.                |
| Sharpness                                      | $w / D_\mathrm{px} > 0.3$ | $0.6$                                                 | "The photo is soft: the edges of the target are blurred." Hold the camera steady or rest it on something, let it focus on the target and retake.       |
| Hole size                                      | under 6 px                | 3.5 px                                                | "A bullet hole is only about N px across in this photo." Move closer so the target fills more of the frame, or use the full resolution of the camera.  |
| Contrast, with a black area                    | $P - K < 80$              | $45$                                                  | "The black area and the paper are close in brightness." Retake with more light on the target and without a photo filter.                               |
| Brightness, without contrast                   | $B < 90$                  | $50$, for a selected target without a black zone only | "The photo is dark: even its brightest part is dim." Retake with more light on the target and without a photo filter.                                  |
| Glare                                          | share $> 0.04$            | $0.15$                                                | "A bright reflection covers part of the paper." Retake with the light from the side, or turn the sheet a little to move the reflection off the target. |
| Uneven light                                   | $u > 0.25$                | $0.45$                                                | "The light is uneven: one side of the target is much darker than another." Retake in an even light with no shadow of your hand or phone on the sheet.  |

Without a black area and with no edge of a target or a hole found, the photo is reported at the bad level with "No edge of a target or a hole was found in this photo." and the fix "Retake with the target in the frame, in even light and held steady, or set the scale by hand." (the run is not held: with no target applied it already asks for the scale). With edges, a target without a black area (all white, or rings only) is not told that something is missing. Its size message reads "The photo is only N px on its longer side." with the hole size's fix, judged as a hole of one eightieth of the longer side (fair under 480 px, bad under 280 px).

A selected target (the group's target record, or the target found for sure) is a hint, never a requirement: the photo may show only its center, cut through its rings or show the whole sheet, so no ring, outer border or size is expected and none is warned about. The one thing used is whether a ring's fill is black (`layoutOf`; a record with no fills gives none, as do most records today). With a black zone, a photo with no black area found (it may fill the frame) is not judged by its brightness, and its darkest 5 % above grey level 110 (fair) or 150 (bad) says "The black zones of the target look grey." With a target without a black zone, a dark photo is at the bad level; without a target it stays at the fair level, since a photo filled by a black zone looks the same. The framing note is left out as soon as a target is known, and tilt is not given for a black area the frame cuts.

Code: `apps/web/src/lib/photo-quality.ts`, `photoQuality`, `belowMinimum`, `layoutOf`, `limits`, `edgeWidth`, `edgeSharpness`, `gridMeasures`. `apps/web/src/lib/hole-detection.worker.ts`, `handleFace`. `apps/web/src/components/hole-detection.tsx`, `QualityNotes`.

## Symbols

| Symbol                                  | Meaning                                                                                                                              | Stored unit | Unit in `apps/web` |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------ |
| $d_b$                                   | Bullet diameter or expected hole diameter                                                                                            | mm          | m                  |
| $k_\mathrm{px}$                         | Photo pixels per m of the target near the region                                                                                     | no kind     | px/m               |
| $h$                                     | Visible hole diameter over the bullet diameter                                                                                       | 1           | 1                  |
| $D_\mathrm{px}$, $D$                    | Expected hole diameter in photo and in working pixels                                                                                | no kind     | px                 |
| $b$                                     | Block size, photo pixels per working pixel                                                                                           | 1           | 1                  |
| $W$, $H$                                | Width and height of the region with its margin                                                                                       | no kind     | px                 |
| $\bar I_c$, $F_c$                       | Mean color of a block (0 to 255) and its logarithm                                                                                   | no kind     | 1                  |
| $\mu$, $m$, $\Sigma$                    | Hole color, median and covariance of the surroundings in log RGB                                                                     | no kind     | 1                  |
| $w$, $\Delta$                           | Unit color axis and the separation of hole and surroundings along it                                                                 | no kind     | 1                  |
| $\theta$, $s_\mathrm{in}$               | Tilt of the black area's plane and its share inside the photo                                                                        | degree, 1   | degree, 1          |
| $P$, $K$, $u$                           | Paper level, black level (0 to 255) and the relative difference of the light between the paper's four sides                          | no kind     | 1                  |
| $P$                                     | Projection onto the color axis, 0 to 255                                                                                             | no kind     | 1                  |
| $r$, $\sigma$, $f$                      | Box radius, scale, scale over hole diameter                                                                                          | no kind     | px, px, 1          |
| $L_{xx}, L_{yy}, L_{xy}$                | Second differences of the smoothed projection                                                                                        | no kind     | 1/px²              |
| $\mathcal{R}$                           | Scale-normalized blob response                                                                                                       | no kind     | 1                  |
| $D_\mathrm{hole}$, $D_\mathrm{part}$    | Hole diameter at a peak, disc diameter per shot of a part                                                                            | no kind     | px                 |
| $r_5$, $c_5$                            | Median response and median top-hat contrast of the five strongest peaks                                                              | no kind     | 1                  |
| $\kappa$                                | Share of $r_5$ a peak must reach                                                                                                     | 1           | 1                  |
| $\delta$                                | Distance of a mask pixel to the nearest pixel outside the mask                                                                       | no kind     | px                 |
| $A$, $k$                                | Area of a part, peaks in it                                                                                                          | no kind, 1  | px², 1             |
| $D_0$, $D'$                             | Expected hole size, refined size of a run                                                                                            | mm, no kind | m, px              |
| $d_\mathrm{hole}$                       | Measured hole diameter of an accepted shot                                                                                           | mm          | m                  |
| $d_c$, $d_\mathrm{nearest}$, $\Delta_d$ | Nominal diameter of a caliber class, of the class nearest to the hole size, and the resolution under which classes share a hole size | mm          | m                  |
| $Y$, $t$                                | Luma, Otsu threshold                                                                                                                 | no kind     | 0 to 255           |
| $\omega_0, \omega_1$, $\mu_0, \mu_1$    | Class weights and mean lumas below and above $t$                                                                                     | no kind     | 1                  |
| $s$                                     | Photo pixels per mm of a target, from its black diameter                                                                             | no kind     | px/mm              |
| $\rho_j$, $r_i$                         | Mean radius of a ring found and radius of a target ring                                                                              | no kind, mm | px, mm             |
| $a_j$, $e_j$                            | Share of a ring's ellipse its line covers, relative radius error of a match                                                          | 1           | 1                  |
| $n_\mathrm{miss}$, $n_\mathrm{extra}$   | Target rings expected and not found, rings found that match none                                                                     | 1           | 1                  |
| $S$                                     | Score of a target                                                                                                                    | 1           | 1                  |
| $n_\mathrm{false}$, $n_\mathrm{missed}$ | Proposals without a reference hole, reference holes without a proposal                                                               | 1           | 1                  |
| $g$, $\phi$                             | Ring spacing, turn of the target's axes on the photo                                                                                 | mm, degree  | mm, rad            |

## Assumptions

- A hole shows one color, the backing seen through it, that differs from the paper or the black area around it along one direction in log RGB.
- Holes are round blobs about the expected size, within 0.7 to 1.4 of it.
- Overlapping holes form one connected part whose area is shared equally by its peaks.
- With a found target, a dark mark on the black area and a light mark on the paper are print unless their confidence reaches 0.8, and marks where the ring numerals or the quarter marks of the black area stand are print when they appear at three or more places and are no larger than the print there (section Print on the target).
- Quarter marks are small marks about a hole's size on the four axes at the black area's edge. Where a target prints another kind of mark, it is proposed as a hole.

## Limits

- The thresholds and scale sets are the app's own values from a prototype, without a published source. So is the resolution $\Delta_d$ of the caliber candidates. So are the limits of the photo quality check.
- The photo quality check reads the black area's ellipse: a target whose black area is not found is judged by brightness, glare and light over the whole photo, edge sharpness and size. A tilt of a photo whose target shows no black area, and a reflection on the black area, are not measured. A black zone that fills the photo of a target that is not selected looks like a dark photo (a fair note). The blur of a photo with thin rings and no hole is not measured. A photo with none of the problems may still give wrong or missing holes.
- Torn or elongated holes, holes in a printed line and very close holes may be missed or miscounted. The user confirms, moves or deletes each proposal.
- A hole within half a hole of the photo's edge is not proposed.
- A shadow confined to the outer paper can be mistaken for the sheet edge while the black area stays lit, so holes in that shadow can be omitted. Marking a region bypasses the automatic sheet boundary.
- A hole whose backing is about as dark as the black area around it, with light torn rims, is often missed there.
- A hole where print stands (a numeral, a quarter mark) whose part has a disc diameter of up to 1.2 times the lower median of the print there is dropped with it. A hole on a numeral or beside it that makes a part above that stays, unless the part reaches past what a hole can be (1.4 times the expected size).
- Print whose parts differ by more than about a fifth in disc diameter (digits of quite different sizes on one target) can read as holes on print: numerals of 4 and 5 mm width pass, a 6.5 mm width among 4 mm ones does not (synthetic digits).
- A run whose strongest peaks are smaller than half the expected hole size is cut as grain, so holes visible at under about half the expected size are not found without a picked hole.
- A hole under 4 photo pixels across is refused. So is a region whose working image would leave a hole fewer than 4 working pixels.
- Without a known scale or a hole size the search cannot tell targets of equal ring ratios and different size apart: they are an equal choice, also on a photo of the smaller target that shows all its rings.
- The holes set the scale only when they stand on the black area and show lighter than it.
- The target search does not read the ring numerals: on a photo of an insert card the targets whose inner rings stand in the same ratios are offered for the user to choose.
- The photo scale comes from the sheet's calibration near the middle of the region, with a found target near the target. Perspective across the region and the paper around the target is not corrected per hole.
- With a found target, the classical detector proposes a round mark alone on the paper outside the rings (a printed dot, a round letter, a paster not much larger than a hole, a stain) as a shot that scores 0. It drops misses there that touch each other or print, tape or the paper's edge, and a miss there whose axis ratio passes $\sqrt{2}$ (keyholed, torn, or seen past 45 degrees off square). The learned detector proposes any mark outside the rings that it takes for a hole.
- On the printed zero target (Shot groups, Zero target) a run finds one polarity: the light holes in the black square need a region about the square, the dark holes on the paper a second run. The dark run over the whole sheet proposes nothing on the black square while the light holes in it lie inside it (0 proposals on the print of a synthetic render with five holes near the center); the corner marks, the digits, the cross and the check bar give none. A light hole that cuts the square's edge encloses no area, so the dark run can still propose spots of the square near it (3 on a synthetic render with one such hole). Light holes in the square that merge into an area larger than a hole leave the square in the dark run too. A tight group of overlapping holes of either polarity around a hole-sized patch it leaves unshot is dropped as print when the group is thicker than $0.92 D$.
- Research log: [blob detector against an area-count detector](../research/hole-detection-blob-detector.md), [target center on a tilted photo](../research/hole-detection-target-centre.md), [rings needed to apply a target](../research/hole-detection-ring-match-count.md).

## Sources

- [Fisher 1936](../bibliography.md#fisher-1936): linear discriminant of two classes, pp. 179 to 188, equation numbers unverified.
- [Lindeberg 1998](../bibliography.md#lindeberg-1998): scale-normalized derivatives and blob detection with automatic scale selection, section numbers unverified.
- [Serra 1982](../bibliography.md#serra-1982): erosion, dilation, opening and the top-hat, chapter numbers unverified.
- [van Herk 1992](../bibliography.md#van-herk-1992), pp. 517 to 521, and [Gil 1993](../bibliography.md#gil-1993), pp. 504 to 507: running minimum and maximum with three comparisons per pixel.
- [Felzenszwalb 2012](../bibliography.md#felzenszwalb-2012), pp. 415 to 428: Euclidean distance transform by the lower envelope of parabolas.
- [Otsu 1979](../bibliography.md#otsu-1979), pp. 62 to 66: threshold that maximizes the between-class variance.
- [Andrew 1979](../bibliography.md#andrew-1979), pp. 216 to 219: convex hull by the monotone chain.
- [ITU-R BT.601](../bibliography.md#itu-r-bt-601): luma weights, section number unverified.
- [Fitzgibbon 1999](../bibliography.md#fitzgibbon-1999), pp. 476 to 480, in the form of [Halir 1998](../bibliography.md#halir-1998), pp. 125 to 132: direct least-squares ellipse fit.
- [Gurdjos 2006](../bibliography.md#gurdjos-2006), pp. 238 to 252, and [Gurdjos 2002](../bibliography.md#gurdjos-2002), pp. 252 to 266: the center and the plane of concentric circles seen in perspective.
