#!/usr/bin/env node
import { mkdir, stat, access, constants } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Each entry: where it goes on disk, where to fetch it, and (optional) expected size for skip-if-present.
const MODELS = [
  {
    path: 'models/mobilenet_v2/model.json',
    url:  'https://raw.githubusercontent.com/infinitered/nsfwjs/master/models/mobilenet_v2/model.json',
  },
  {
    path: 'models/mobilenet_v2/group1-shard1of1',
    url:  'https://raw.githubusercontent.com/infinitered/nsfwjs/master/models/mobilenet_v2/group1-shard1of1',
    size: 2619461,
  },
  {
    path: 'models/hf/onnx-community/nsfw_image_detection-ONNX/config.json',
    url:  'https://huggingface.co/onnx-community/nsfw_image_detection-ONNX/resolve/main/config.json',
  },
  {
    path: 'models/hf/onnx-community/nsfw_image_detection-ONNX/preprocessor_config.json',
    url:  'https://huggingface.co/onnx-community/nsfw_image_detection-ONNX/resolve/main/preprocessor_config.json',
  },
  {
    path: 'models/hf/onnx-community/nsfw_image_detection-ONNX/quantize_config.json',
    url:  'https://huggingface.co/onnx-community/nsfw_image_detection-ONNX/resolve/main/quantize_config.json',
  },
  {
    path: 'models/hf/onnx-community/nsfw_image_detection-ONNX/onnx/model_quantized.onnx',
    url:  'https://huggingface.co/onnx-community/nsfw_image_detection-ONNX/resolve/main/onnx/model_quantized.onnx',
    size: 87333629,
  },
  {
    path: 'models/detectors/nudenet_320n.onnx',
    url:  'https://huggingface.co/deepghs/nudenet_onnx/resolve/main/320n.onnx',
    size: 12150158,
  },
];

async function existsWithSize(absPath, expectedSize) {
  try {
    const s = await stat(absPath);
    if (!s.isFile()) return false;
    if (expectedSize != null && s.size !== expectedSize) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchToFile(url, absPath) {
  await mkdir(dirname(absPath), { recursive: true });
  // curl honours system proxy/DNS more reliably than node fetch in sandboxed shells.
  await run('curl', ['-sSfL', '--retry', '3', '--retry-delay', '2', '-o', absPath, url]);
  const s = await stat(absPath);
  return s.size;
}

async function ensureModels() {
  console.log('-- Models --');
  for (const m of MODELS) {
    const abs = join(ROOT, m.path);
    if (await existsWithSize(abs, m.size)) {
      console.log(`  skip  ${m.path}`);
      continue;
    }
    process.stdout.write(`  pull  ${m.path} ... `);
    const bytes = await fetchToFile(m.url, abs);
    console.log(`${(bytes / 1024 / 1024).toFixed(1)} MB`);
  }
}

function run(cmd, args, opts = {}) {
  return new Promise((resolveP, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolveP() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

async function ensureVenv() {
  console.log('-- Python venv --');
  const venvPython = join(ROOT, '.venv', 'bin', 'python');
  let hasVenv = false;
  try { await access(venvPython, constants.X_OK); hasVenv = true; } catch {}

  if (!hasVenv) {
    const py = process.env.SETUP_PYTHON ?? 'python3';
    console.log(`  create .venv via ${py} -m venv .venv`);
    await run(py, ['-m', 'venv', '.venv']);
  } else {
    console.log('  skip  .venv already exists');
  }

  console.log('  install requirements.txt (this can take a few minutes)');
  await run(join(ROOT, '.venv', 'bin', 'pip'), ['install', '--disable-pip-version-check', '-q', '-r', 'requirements.txt']);
}

async function main() {
  await ensureModels();
  await ensureVenv();
  console.log('\nSetup complete. Try:');
  console.log('  pnpm start            # web UI at http://localhost:3000');
  console.log('  pnpm bench            # CLI run (clean mode)');
}

main().catch((e) => {
  console.error(`\nsetup failed: ${e.message}`);
  process.exit(1);
});
