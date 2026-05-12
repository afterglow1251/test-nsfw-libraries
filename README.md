# nsfw-libs-compare

Side-by-side benchmark of four NSFW image libraries on the same image set, with a
drag-and-drop web UI for inspecting per-image predictions.

## Libraries under test

| Key             | Package                      | Type        | License of bundled model |
|-----------------|------------------------------|-------------|--------------------------|
| nsfwjs          | `nsfwjs`                     | classifier  | MIT (model: MobileNetV2) |
| hf-transformers | `@huggingface/transformers`  | classifier  | Apache-2.0 (Falconsai ViT) |
| tfjs-node       | `@tensorflow/tfjs-node`      | classifier  | MIT (raw MobileNetV2 ggm) |
| nudenet         | Python sidecar (`ultralytics`) | **detector** | **AGPL-3.0** (NudeNet + YOLOv8) |

The three classifier lanes return a single global label per image. NudeNet returns
**bounding-box detections** for 18 anatomical classes (e.g. `MALE_GENITALIA_EXPOSED`,
`FEMALE_BREAST_COVERED`). For images where a small NSFW region is surrounded by
clothed/SFW content, the classifiers tend to dilute the signal and report `normal`;
the detector flags the local region.

⚠️ The NudeNet lane uses an AGPL-3.0 model. Fine for R&D, internal tools, and
open-source projects. For closed-source commercial use, either buy an Ultralytics
enterprise license or strip this lane.

## Requirements

- Node.js ≥ 20, pnpm ≥ 9
- Python 3 (system Python is fine; venv is created locally)
- ~2 GB free disk (~200 MB models, ~1 GB Python venv)

## Setup

```bash
pnpm install     # node deps
pnpm bootstrap       # downloads models + creates .venv with ultralytics
```

`pnpm bootstrap` is idempotent — re-running skips anything already present.

`@tensorflow/tfjs-node` will compile a native addon during `pnpm install` — slow first time.

## Usage

1. Drop test images into `images/`, or use the web UI to upload from a folder.
2. Web UI: `pnpm start` → http://localhost:3000
3. CLI, clean sequential mode (reportable numbers): `pnpm bench`
4. CLI, fast parallel mode (dev loop): `BENCH_MODE=fast node src/run-all.js`

### `pnpm bench` — clean sequential mode

Runs each lane one at a time. Use this when you want reportable per-lane numbers.
`BENCH_MODE=fast node src/run-all.js` runs lanes in parallel — faster wall-clock,
but `inferenceMs` reflects CPU contention and is **not comparable across lanes**.

`MAX_CONCURRENCY=N` caps concurrent lanes in fast mode (useful on memory-constrained hosts).

Each lane writes `results/<library>.json` with per-image predictions and timing.
`run-all.js` additionally writes `results/summary.json` with aggregate stats.

## Notes

- On Apple Silicon, `@tensorflow/tfjs-node` runs on CPU — same backend for every lane, so comparisons stay fair.
- NudeNet detections include bounding-box coordinates in `raw[i].box`; the web UI renders them as label chips with the box in the tooltip.
- Only `pnpm bench` numbers should be quoted in cross-library comparisons.
