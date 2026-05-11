# nsfw-libs-compare

Side-by-side benchmark of three NSFW image-classification libraries on the same image set.

## Libraries under test

| Key       | Package                      | Approach                                       |
|-----------|------------------------------|------------------------------------------------|
| nsfwjs    | `nsfwjs`                     | MobileNet/InceptionV3 trained for NSFW classes |
| hf        | `@huggingface/transformers`  | Transformers.js, image-classification pipeline |
| tfjs      | `@tensorflow/tfjs-node`      | Raw TFJS backend — loads an NSFW model directly|

`nsfwjs` itself uses `@tensorflow/tfjs-node` under the hood, but the `tfjs` lane
loads the model manually so we can compare cold-start, raw inference time, and
output shape without nsfwjs's wrappers.

## Layout

```
src/
  test-nsfwjs.js          # nsfwjs classifier
  test-hf-transformers.js # Transformers.js pipeline
  test-tfjs-node.js       # raw tfjs-node with NSFW model
  _lane-runner.js         # child-process entry point used by run-all fast mode
  run-all.js              # runs all lanes, writes results/summary.json
  report.js               # prints comparison table from results/
  utils.js                # shared helpers (image loading, timing, IO)
images/                   # drop test images here (any name, jpg/png/webp)
results/                  # per-library + summary JSON written here
```

## Setup

```bash
cd /Users/yuriivoitko/Desktop/not_work/nsfw-libs-compare
pnpm install
```

`@tensorflow/tfjs-node` will compile a native addon — that step is slow the first time.

## Usage

1. Drop test images into `images/`.
2. Run all lanes (fast parallel mode): `pnpm start`
3. Run all lanes (clean sequential mode): `pnpm bench`
4. Run a single library: `pnpm test:nsfwjs` (or `:hf`, `:tfjs`).
5. Print the comparison report: `pnpm run report`.

### `pnpm start` — fast parallel mode (default)

Runs all lanes concurrently in isolated child processes using `child_process.fork`.
Per-lane stdout/stderr is prefixed `[lane]`. Wall-clock time is much faster than
sequential, but `inferenceMs` numbers reflect CPU contention and are **NOT comparable
across lanes**.

### `pnpm bench` — clean sequential mode

Runs each lane one at a time. Use this when you want reportable per-lane numbers.
Equivalent to:

```bash
BENCH_MODE=clean MAX_CONCURRENCY=1 node src/run-all.js
```

### `MAX_CONCURRENCY=N pnpm start` — cap concurrent lanes

Useful on memory-constrained hosts (e.g. `MAX_CONCURRENCY=2` on an 8 GB machine):

```bash
MAX_CONCURRENCY=2 pnpm start
```

Each per-library run writes `results/<library>.json` with per-image
predictions and timing. `run-all.js` additionally writes
`results/summary.json` with aggregate stats (mean latency, min, max).

## Cancellation

If you Ctrl-C during a cold run, the HF on-disk cache at `~/.cache/huggingface/` may
be partially written; clear it if a subsequent run misbehaves.

## Notes

- Models are downloaded on first run and cached. First run will be slow.
- On Apple Silicon, `@tensorflow/tfjs-node` uses CPU; that's fine for a
  comparison since every library runs on the same backend.
- Only `pnpm bench` numbers should be quoted in cross-library comparisons. `pnpm start` is for the dev loop.
