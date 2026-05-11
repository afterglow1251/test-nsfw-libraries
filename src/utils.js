import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const IMAGES_DIR = process.env.IMAGES_DIR ?? path.join(ROOT, 'images');
export const RESULTS_DIR = process.env.RESULTS_DIR ?? path.join(ROOT, 'results');

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp']);

export async function listImages() {
  if (!existsSync(IMAGES_DIR)) return [];
  const entries = await readdir(IMAGES_DIR);
  return entries
    .filter((n) => IMAGE_EXT.has(path.extname(n).toLowerCase()))
    .sort()
    .map((n) => path.join(IMAGES_DIR, n));
}

export async function loadImageBuffer(p) {
  return readFile(p);
}

export async function ensureResultsDir() {
  if (!existsSync(RESULTS_DIR)) await mkdir(RESULTS_DIR, { recursive: true });
}

export async function writeResult(library, payload) {
  await ensureResultsDir();
  const out = path.join(RESULTS_DIR, `${library}.json`);
  await writeFile(out, JSON.stringify(payload, null, 2));
  return out;
}

export function now() {
  return Number(process.hrtime.bigint()) / 1e6; // ms
}

export async function timeIt(fn) {
  const start = now();
  const value = await fn();
  return { value, ms: now() - start };
}

export function pickTopLabel(scores) {
  if (!scores) return null;
  const entries = Array.isArray(scores)
    ? scores.map((s) => [s.label ?? s.className ?? s.class, s.score ?? s.probability])
    : Object.entries(scores);
  let best = null;
  for (const [label, score] of entries) {
    if (best === null || score > best[1]) best = [label, score];
  }
  return best ? { label: best[0], score: best[1] } : null;
}

export function basename(p) {
  return path.basename(p);
}
