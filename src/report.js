import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { RESULTS_DIR } from './utils.js';

const files = (await readdir(RESULTS_DIR).catch(() => []))
  .filter((f) => f.endsWith('.json') && f !== 'summary.json');

if (files.length === 0) {
  console.log('No results yet. Run `npm run test:all` first.');
  process.exit(0);
}

const byImage = new Map();
const stats = {};

for (const f of files) {
  const lib = path.basename(f, '.json');
  const data = JSON.parse(await readFile(path.join(RESULTS_DIR, f), 'utf8'));
  const times = (data.results ?? []).map((r) => r.inferenceMs);
  stats[lib] = {
    loadMs: data.loadMs,
    n: times.length,
    meanMs: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
  };
  for (const r of data.results ?? []) {
    if (!byImage.has(r.file)) byImage.set(r.file, {});
    byImage.get(r.file)[lib] = r.top ? `${r.top.label}=${(r.top.score ?? 0).toFixed(2)}` : '—';
  }
}

console.log('\n# Per-image top label\n');
console.table(Object.fromEntries(byImage));

console.log('\n# Timing (ms)\n');
console.table(stats);
