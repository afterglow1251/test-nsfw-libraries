import { fork } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { unlink, readFile } from 'node:fs/promises';

import { writeResult, listImages, RESULTS_DIR } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const LANES = [
  { name: 'nsfwjs',          module: './test-nsfwjs.js',          fn: 'runNsfwjs' },
  { name: 'hf-transformers', module: './test-hf-transformers.js', fn: 'runHfTransformers' },
  { name: 'tfjs-node',       module: './test-tfjs-node.js',       fn: 'runTfjsNode' },
  { name: 'nudenet',         module: './test-nudenet.js',         fn: 'runNudenet' },
];

const BENCH_MODE = process.env.BENCH_MODE ?? 'fast';
const maxConcurrency = process.env.MAX_CONCURRENCY
  ? Number(process.env.MAX_CONCURRENCY)
  : BENCH_MODE === 'clean' ? 1 : LANES.length;

function aggregate(out) {
  if (!out?.results?.length) return null;
  const times = out.results.map((r) => r.inferenceMs);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const min = Math.min(...times);
  const max = Math.max(...times);
  return { count: times.length, loadMs: out.loadMs, mean, min, max };
}

// Pre-run sweep: remove stale result files
for (const { name } of LANES) {
  try {
    await unlink(path.join(RESULTS_DIR, `${name}.json`));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

// Pre-flight check images
const images = await listImages();
if (images.length === 0) {
  console.warn('WARNING: No images found in images/ — drop some .jpg/.png/.webp files in there. Lanes will produce empty results.');
}

// Exit code tracking per lane
const exitCodes = {};

if (BENCH_MODE === 'fast') {
  // ---- FAST MODE: fork each lane in a child process ----
  const laneRunnerPath = path.resolve(__dirname, '_lane-runner.js');
  const activeChildren = new Map(); // name -> child

  function shutdown() {
    console.error('\n[run-all] Caught signal — terminating child processes...');
    for (const [, child] of activeChildren) {
      try { child.kill('SIGTERM'); } catch (_) {}
    }
    setTimeout(() => {
      for (const [, child] of activeChildren) {
        try { child.kill('SIGKILL'); } catch (_) {}
      }
      process.exit(130);
    }, 5000).unref();
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  function spawnLane({ name, module: mod, fn }) {
    const absModuleUrl = pathToFileURL(path.resolve(__dirname, mod)).href;
    const child = fork(laneRunnerPath, [name, absModuleUrl, fn], { silent: true });
    activeChildren.set(name, child);

    createInterface({ input: child.stdout, crlfDelay: Infinity })
      .on('line', (line) => process.stdout.write(`[${name}] ${line}\n`));
    createInterface({ input: child.stderr, crlfDelay: Infinity })
      .on('line', (line) => process.stderr.write(`[${name}] ${line}\n`));

    return new Promise((resolve) => {
      child.on('exit', (code) => {
        exitCodes[name] = code ?? 1;
        activeChildren.delete(name);
        resolve();
      });
    });
  }

  // Promise pool capped at maxConcurrency
  const queue = [...LANES];
  const inFlight = new Set();

  async function drainQueue() {
    while (queue.length > 0 || inFlight.size > 0) {
      while (inFlight.size < maxConcurrency && queue.length > 0) {
        const lane = queue.shift();
        const p = spawnLane(lane).then(() => inFlight.delete(p));
        inFlight.add(p);
      }
      if (inFlight.size > 0) await Promise.race(inFlight);
    }
  }

  await drainQueue();

} else {
  // ---- CLEAN MODE: sequential direct import ----
  for (const { name, module: mod, fn } of LANES) {
    console.log(`\n=== ${name} ===`);
    try {
      const absModuleUrl = pathToFileURL(path.resolve(__dirname, mod)).href;
      const m = await import(absModuleUrl);
      if (typeof m[fn] !== 'function') throw new Error(`${mod} does not export ${fn}`);
      await m[fn]();
      exitCodes[name] = 0;
    } catch (e) {
      console.error(`[${name}] FAILED:`, e.message);
      exitCodes[name] = 1;
    }
  }
}

// ---- Aggregation ----
const contended = maxConcurrency > 1;
const summary = {
  startedAt: new Date().toISOString(),
  mode: BENCH_MODE,
  maxConcurrency,
  contended,
  libraries: {},
};

for (const { name } of LANES) {
  const resultPath = path.join(RESULTS_DIR, `${name}.json`);
  try {
    const raw = await readFile(resultPath, 'utf8');
    const out = JSON.parse(raw);
    const agg = aggregate(out);
    summary.libraries[name] = agg
      ? { ok: true, ...agg }
      : { ok: out.ok === false ? false : true, ...(out.ok === false ? { error: out.error } : {}) };
  } catch (_) {
    const code = exitCodes[name];
    if (code === 0) {
      summary.libraries[name] = { ok: true, count: 0, note: 'no result file (likely no images)' };
    } else {
      summary.libraries[name] = {
        ok: false,
        error: code != null ? `child exited with code ${code}` : 'no result file',
      };
    }
  }
}

await writeResult('summary', summary);

if (contended) {
  console.warn(
    '\nWARNING: parallel mode — inferenceMs not comparable across lanes. ' +
    'Re-run with BENCH_MODE=clean (or `pnpm bench`) for reportable numbers.'
  );
}

console.log('\n=== summary ===');
console.table(summary.libraries);

const anyFailed = Object.values(summary.libraries).some((l) => l.ok === false);
process.exit(anyFailed ? 1 : 0);
