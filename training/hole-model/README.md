# Hole model training

Trains the hole center heatmap net of the target photo editor from random weights, exports it to ONNX and writes every score to `scores.json` next to the model. It is a Python project with its own lockfile, outside the pnpm workspace, the app bundle and `pnpm test`.

## License rule

The trained weights are to be published as CC-BY-SA-4.0, so nothing in this project may carry third-party terms into them:

- No `ultralytics` package: its AGPL-3.0 also covers models trained from scratch with its code (https://www.ultralytics.com/license).
- No pretrained weights: no `torchvision`, `timm`, `huggingface-hub` or `safetensors` package, no use of `torch.hub` or `torchvision.models` (aliases included), no `torch.load`, `from_pretrained` or URL downloads of weights, and no checkpoint files in the project. Training always starts from random weights and never loads a checkpoint.
- Training photos only under a license that allows CC-BY-SA-4.0 weights.

`uv run license-check` enforces the first two points on `pyproject.toml`, `uv.lock` and every Python file and weight file in the project (outside `.venv/`, `runs/` and `data/`), and exits 1 with a list of findings.

## Setup and checks

```sh
cd training/hole-model
uv sync --locked
uv run license-check && uv run ruff format --check . && uv run ruff check . && uv run basedpyright && uv run pytest
```

`onnxruntime` is pinned to the `onnxruntime-web` version of the model manifest, so the parity check runs on the app's runtime version.

## Data

The synthetic photos come from the generator of `packages/target-recognition` (run from that folder after `pnpm install` and `pnpm run build`). Holes of 8 to 32 px are half to twice the net's 16 px working size, so a wrongly expected size degrades gently:

```sh
node test/fixtures/target-photos/make-synthetic.mts --out ../../training/hole-model/data/train --seed 1000 --count 3000 --size 256 --diameter 8,32 --holes 0,10
node test/fixtures/target-photos/make-synthetic.mts --out ../../training/hole-model/data/validation --seed 2 --count 200 --size 256 --diameter 8,32 --holes 0,10
node test/fixtures/target-photos/make-synthetic.mts --out ../../training/hole-model/data/test --seed 3 --count 300 --size 256 --diameter 8,32 --holes 0,10
```

An input list maps the splits `train`, `validation`, `test` and `holdout` to label set files (the format of `packages/target-recognition/src/label-set.ts`), with paths relative to the list; `inputs/synthetic.json` lists the three sets above. Training photos are used at their own scale; validation and test photos are scaled so their hole shows at 16 px, as the app does.

The CLI refuses a list in which a photo (by `sha256`) or a session sits in two splits. It reads only the `sha256` and session of holdout photos and never opens a holdout photo or scores it. It checks every photo it opens against its `sha256`.

## Real photos

`convert` turns merged hole marks of real photos (one JSON row per photo: the model's marks in px, the regions with unresolved holes, and the answer of the photo check) into the label sets `train.json` and `validation.json`:

```sh
uv run hole-model convert --labels <merged marks> --posts <corpus images.jsonl> --holdout <holdout folder>... --out data/real
```

| Answer                   | Label                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `correct`, `correction`  | `real confirmed`: the confirmed or corrected marks                                       |
| `unchecked`, `fix_later` | `real unchecked`: the model's marks, only for photos whose marks are complete or partial |
| `unusable`               | dropped                                                                                  |

The owner's verdict (`owner_verdict`, see [Owner verdicts](#owner-verdicts)) comes first: `correct` makes the photo `real owner-confirmed`, `unusable` drops it.

- The regions with unresolved holes become `masked` boxes (x, y, width, height in px): the loss and the scores leave them out, so they teach neither hole nor background. On a `real confirmed` or `real owner-confirmed` photo the boxes leave out the square of each mark (its diameter across, at least the photo's median), so each hole of a touching cluster trains and scores as a hole.
- A photo is dropped when its image or original sha256 matches a holdout photo, it comes from a holdout photo's source post, or its dHash is within 6 bits of a holdout photo's, so a re-encoded or resized copy goes too. Of the holdout folders only the `sha256`, `source_group` and `dhash` of `manifest.json` and the `sha256`, `original_sha256` and `source_group` of `images.jsonl` are read; `convert` refuses a manifest row without a `dhash`.
- The session is the source post. A fixed share of the posts (`--validation-share`, default 0.2, above 0 and below 1, chosen by the hash of the post) forms the validation split, so one post's photos sit in one split.
- Each photo gets the median hole diameter of its marks; a photo without one is dropped.

The `dhash` of each holdout photo is stored once by a step on the holdout side, which opens the holdout photos (`file` of each `manifest.json` row) and writes the hash next to their `sha256`:

```sh
uv run hole-model holdout-dhash --holdout <holdout folder>...
```

The hash is the 64-bit difference hash of the photo after its EXIF rotation, in grayscale at 9 x 8 px (Lanczos): bit 8 x row + column is set where a pixel is brighter than its right neighbor. Target photos of the same face can sit within 6 bits of each other, so the drop also takes some photos that are not copies.

Label set entries may carry `data` (`synthetic` when absent, `real owner-confirmed`, `real confirmed` or `real unchecked`) and `masked`. Real training photos are scaled so their hole shows at 16 px, as the app does; with `--real-scale-jitter` each drawn real photo shows its hole at a random 8 to 32 px instead, the hole sizes of the synthetic photos. A photo smaller than the crop is edge-padded and the padding masked. An input list for real photos names the synthetic and the real training sets under `train` and only `data/real/validation.json` under `validation`, so the threshold and early stopping use real photos only.

## Checked marks

Checked hole marks of real photos stay in a local marks file, outside the repository, as the photos they describe do. The file has the merged-marks format of `convert` (`--labels <marks file>`), with `image` relative to the corpus folder (the folder of `images.jsonl`, which `convert` resolves it against). On a checked photo every hole of a touching cluster has its own mark, and a region stays masked only where holes and damage cannot be told apart.

Each row adds to the merged-marks fields:

- `split`: `train` or `validation`, as `convert` assigns it.
- `checked_by` and `changes`: what the check changed against the old marks: marks `added`, `removed` (old index) and `moved` (old index, from and to in px), the old regions resolved or still unresolved, and the old marks (`old_holes`, x, y and diameter in px) and regions (`old_regions`, px boxes).
- `verdict`: `correct` (old marks unchanged and no region), `correction` or `unusable`; `unchecked` keeps the machine marks of a photo the check did not reach.

A person spot-checks a sample on a local page, which shows each photo with the old and the corrected marks and saves an OK or wrong verdict with a note per photo:

```sh
uv run python -m hole_model.review_marks --photos <corpus folder> --marks <marks file> --holdout <holdout folder>...
```

It leaves out every photo that `convert` drops as a holdout match, before the sample is drawn, so the page never shows one. It serves on 127.0.0.1 with a random token in the address, opens the browser and saves to `runs/mark-review.json` (`--out`). A verdict file of another sample, or of the same photos with other marks, is refused. The sample is 30 checked photos (`--size`), an equal share from each of three strata of touching holes (none, 1 to 3, 4 or more; centers closer than the mean diameter of the two holes), drawn with seed 57 (`--seed`), a stratum short of photos filled from the others; a stopped review resumes at the first photo without a verdict.

## Owner verdicts

The owner rates every checked photo in a review folder, outside the repository, as the photos stay local. It holds one JPEG per checked training and validation photo (1600 px on the long side) with its checked marks circled and numbered and its masked boxes dashed, an `index.html` and a `README.txt`. The photos the check judged unusable are in it too, flagged; holdout matches are left out, by the keys `convert` drops them by.

```sh
uv run python -m hole_model.review_folder --photos <corpus folder> --marks <marks file> --holdout <holdout folder>... --post-texts <manifest.json> --out <review folder>
```

With `--post-texts`, a local `manifest.json` that gives the `post_text` of each photo by its original `sha256`, each photo gets a shot-count hint: the counts its forum post states ("10 Schuss", "fünf Treffer", "5 shots"). A photo is flagged for a count check when its post states one or more counts and its mark count is none of them; flagged photos come first. A photo with no stated count gets no flag, only a hint when its mark count is not 3, 5, 10 or 20. The builder prints how many photos are flagged and how many have a stated count. The hint is advisory, as a post may describe several groups, a series or sighting shots: it never changes marks and goes into `verdicts.json` beside each verdict.

`index.html` opens by double-click, with no server. It shows one photo at a time, starting at the first without a verdict, and takes Fully correct, Improve (with an optional note) or Unusable by button, key or swipe. Verdicts stay in the browser's storage and Export downloads `verdicts.json`. Start over moves the current verdicts to a timestamped backup key in the same storage and starts with none. A verdict belongs to the marks it was given on: rebuilt marks start unjudged.

```sh
uv run python -m hole_model.apply_verdicts --verdicts <review folder>/verdicts.json --marks <marks file>
```

It sets `owner_verdict` (`correct`, `improve` or `unusable`), `owner_note` and `owner_marks` (the digest of the judged marks) on each judged row of the marks file and lists the photos to improve, with their notes. A verdict on marks that changed since the folder was built is skipped and listed. The re-check run before a retrain takes the rows with `owner_verdict` `improve`. `convert` drops the Unusable photos, also those the check kept, and labels the Fully correct ones `real owner-confirmed`, which `scores.json` counts per split. Fully correct holds only while the row's marks match `owner_marks`, so marks changed after the verdict train as `real confirmed` again; Fully correct on a photo the check judged unusable keeps it, when it has marks.

## Train and score

```sh
uv run hole-model train --inputs inputs/synthetic.json --out runs/base --eval-every 0
uv run hole-model score --model runs/base/hole-model.onnx --labels <label set> --threshold <threshold>
```

`--real-share` sets the share of real photos in each batch: 0.5 by default. Of the shares 0, 0.25, 0.5, 0.75 and 1, it has the highest mean F1 score on the real validation split over the seven expected sizes of the wrong-size sweep (0.5 to 2 times the true hole size), each net at its own threshold; `score --believed` gives these scores. Real photos alone (1) score highest at the true size but lose most holes when the app expects half the hole size, as real photos train only at the working size. With `--real-scale-jitter` they keep most holes over the sweep: the mean F1 score of the shares 1, 0.75 and 0.5 is 0.80, 0.79 and 0.74 (0.45, 0.62 and 0.64 without it), at a lower F1 score at the true size. The synthetic test split plays no part in the choice. Every `--eval-every` steps (default 500; 0 keeps the last net, as in the synthetic-only command above) `train` scores the validation split and keeps the net with the best F1 score; it stops after `--patience` checks (default 3) without a better one.

`train` runs on one CPU thread with deterministic algorithms, so the same seed, data and lockfile give the same `scores.json`. It writes to the output folder:

- `hole-model.onnx`: opset 17, input `image` (N x 3 x H x W, RGB in 0..1, H and W multiples of 16), output `heat` (N x 1 x H/2 x W/2 probabilities of a hole center).
- `scores.json`: the git commit (with `-dirty` when anything in this folder is uncommitted), versions (with the `onnxruntime-web` version the parity stands for), seeds, training settings, photo counts per split and data class (`synthetic`, `real owner-confirmed`, `real confirmed`, `real unchecked`), the real share, the real scale jitter and the early stopping steps, the sha256 of each label set file per split, parameters, file size, the largest ONNX Runtime to PyTorch difference on one validation photo, the threshold with the best F1 score on the validation split, the validation and test recall, precision and corrections (median, 90th percentile from 20 photos, maximum), the recall per hole spacing (`recallTouching`, `recallClose`, `recallIsolated`), and the wrong-size sweep: the same scores when the app expects 0.5 to 2 times the true hole size.

`train` exits 1 after writing `scores.json` when ONNX Runtime differs from PyTorch by more than 1e-5 or the ONNX file is larger than 1 MiB.

Scores follow the label set metric of `packages/target-recognition/src/hole-matching.ts`: a peak matches a hole within half a hole diameter, one to one, nearest pairs first; corrections per photo are the larger of false and missed. A hole's spacing, as `packages/target-recognition/scripts/holdout-gate.mts` takes it, is touching when the center of the nearest other labeled hole lies under one hole diameter (the photo's `visibleDiameterPx`) away, close under two, else isolated; a spacing without a scored hole has no recall. Only photos marked usable and complete are scored. `runs/` and `data/` are not committed.
