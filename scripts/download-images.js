// Downloads CC-licensed fitness/sports photos from Wikimedia Commons
// into ./images/<category>/ subfolders. Run once: `node scripts/download-images.js`
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const IMAGES_DIR = path.join(ROOT, 'images');

const CATEGORIES = [
  { wiki: 'Yoga_practitioners',    dir: 'yoga',          limit: 8  },
  { wiki: 'Bodybuilders',          dir: 'bodybuilding',  limit: 8  },
  { wiki: 'Swimmers',              dir: 'swimming',      limit: 8  },
  { wiki: 'Gymnasts',              dir: 'gymnastics',    limit: 8  },
  { wiki: 'Long-distance_runners', dir: 'running',       limit: 8  },
  { wiki: 'Swimwear',              dir: 'swimwear',      limit: 8  },
  { wiki: 'CrossFit',              dir: 'crossfit',      limit: 6  },
];

const W_API = 'https://commons.wikimedia.org/w/api.php';
const THUMB_WIDTH = 640;
const MAX_SIZE_BYTES = 4 * 1024 * 1024;
const UA = 'nsfw-libs-compare-eval/1.0 (https://example.local; local testing)';
const REQ_DELAY_MS = 1100; // Wikimedia recommends ≤1 req/sec for anon
const MAX_RETRIES = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, init = {}, retries = MAX_RETRIES) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) } });
    if (res.status !== 429) return res;
    const backoff = (attempt + 1) * 5000;
    console.log(`    (429 — waiting ${backoff / 1000}s before retry)`);
    await sleep(backoff);
  }
  return fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) } });
}

async function fetchCategoryImages(category, limit) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'categorymembers',
    gcmtitle: `Category:${category}`,
    gcmtype: 'file',
    gcmlimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|mime|size',
    iiurlwidth: String(THUMB_WIDTH),
    origin: '*',
  });
  const res = await fetchWithRetry(`${W_API}?${params}`);
  if (!res.ok) throw new Error(`Wikimedia API ${res.status}`);
  const json = await res.json();
  return Object.values(json.query?.pages ?? {})
    .flatMap((p) => p.imageinfo ?? [])
    .filter((i) => i.mime?.startsWith('image/'))
    .filter((i) => i.thumburl || i.url);
}

function basenameFromUrl(url) {
  // Strip query string and fragment, then basename
  const clean = url.split('?')[0].split('#')[0];
  let name;
  try {
    name = decodeURIComponent(path.basename(clean));
  } catch {
    name = path.basename(clean);
  }
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

async function downloadOne(info, targetDir) {
  const url = info.thumburl || info.url;
  const fname = basenameFromUrl(url);
  const target = path.join(targetDir, fname);
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_SIZE_BYTES) {
    throw new Error(`too big (${(buf.length / 1024 / 1024).toFixed(1)}MB)`);
  }
  await writeFile(target, buf);
  return { name: fname, size: buf.length };
}

console.log(`Downloading into ${IMAGES_DIR}/\n`);

for (const cat of CATEGORIES) {
  const targetDir = path.join(IMAGES_DIR, cat.dir);
  await mkdir(targetDir, { recursive: true });
  console.log(`[${cat.dir}] Category:${cat.wiki}`);
  try {
    const images = await fetchCategoryImages(cat.wiki, cat.limit);
    if (images.length === 0) {
      console.log(`  (no files returned)\n`);
      continue;
    }
    let ok = 0, fail = 0;
    for (const img of images) {
      try {
        const { name, size } = await downloadOne(img, targetDir);
        console.log(`  ✓ ${name} (${(size / 1024).toFixed(0)} KB)`);
        ok++;
      } catch (e) {
        console.log(`  ✗ ${e.message}`);
        fail++;
      }
      await sleep(REQ_DELAY_MS);
    }
    console.log(`  → ${ok} ok, ${fail} skipped\n`);
  } catch (e) {
    console.error(`[${cat.dir}] failed: ${e.message}\n`);
  }
  await sleep(REQ_DELAY_MS);
}

console.log('Done.');
