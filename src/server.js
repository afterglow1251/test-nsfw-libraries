import express from 'express';
import multer from 'multer';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UPLOADS_ROOT = path.join(ROOT, 'uploads');
const PUBLIC_DIR = path.join(ROOT, 'public');
const RUN_ALL = path.join(__dirname, 'run-all.js');

await mkdir(UPLOADS_ROOT, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 500 },
});

const app = express();
app.use(express.static(PUBLIC_DIR));

app.post('/api/run', upload.array('images', 500), async (req, res) => {
  if (!req.files?.length) {
    return res.status(400).json({ error: 'No images uploaded' });
  }

  const sessionId = randomUUID().slice(0, 8);
  const imagesDir = path.join(UPLOADS_ROOT, sessionId, 'images');
  const resultsDir = path.join(UPLOADS_ROOT, sessionId, 'results');
  await mkdir(imagesDir, { recursive: true });
  await mkdir(resultsDir, { recursive: true });

  const seen = new Map();
  for (const file of req.files) {
    let safeName = (file.originalname || 'file')
      .replace(/[^a-zA-Z0-9._/-]/g, '_')
      .replace(/[/\\]+/g, '__')
      .replace(/^_+/, '');
    if (seen.has(safeName)) {
      const n = seen.get(safeName) + 1;
      seen.set(safeName, n);
      const ext = path.extname(safeName);
      const stem = safeName.slice(0, safeName.length - ext.length);
      safeName = `${stem}_${n}${ext}`;
    } else {
      seen.set(safeName, 1);
    }
    await writeFile(path.join(imagesDir, safeName), file.buffer);
  }

  const mode = req.query.mode === 'clean' ? 'clean' : 'fast';
  const maxConcurrency = mode === 'clean' ? '1' : (req.query.maxConcurrency || '');

  const child = fork(RUN_ALL, [], {
    env: {
      ...process.env,
      IMAGES_DIR: imagesDir,
      RESULTS_DIR: resultsDir,
      BENCH_MODE: mode,
      ...(maxConcurrency ? { MAX_CONCURRENCY: maxConcurrency } : {}),
    },
    silent: true,
    cwd: ROOT,
  });

  const logs = [];
  child.stdout.on('data', (d) => logs.push(d.toString()));
  child.stderr.on('data', (d) => logs.push(d.toString()));

  const exitCode = await new Promise((resolve) => child.on('exit', resolve));

  let summary = null;
  try {
    summary = JSON.parse(await readFile(path.join(resultsDir, 'summary.json'), 'utf8'));
  } catch (_) {}

  const lanes = {};
  if (summary) {
    for (const name of Object.keys(summary.libraries)) {
      try {
        lanes[name] = JSON.parse(await readFile(path.join(resultsDir, `${name}.json`), 'utf8'));
      } catch (_) {}
    }
  }

  res.json({ sessionId, exitCode, summary, lanes, logs: logs.join('') });
});

app.get('/api/image/:sessionId/:filename', (req, res) => {
  const { sessionId, filename } = req.params;
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = path.basename(filename);
  const fullPath = path.join(UPLOADS_ROOT, safeSession, 'images', safeName);
  if (!fullPath.startsWith(UPLOADS_ROOT)) return res.status(400).end();
  res.sendFile(fullPath);
});

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, () => {
  console.log(`nsfw-libs-compare web UI → http://localhost:${PORT}`);
});
