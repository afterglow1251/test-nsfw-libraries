import { spawn } from 'node:child_process';
import path from 'node:path';
import { listImages, writeResult, basename, ROOT } from './utils.js';

const LIBRARY = 'nudenet';
const PYTHON = process.env.NUDENET_PYTHON ?? path.join(ROOT, '.venv', 'bin', 'python');
const SCRIPT = path.join(ROOT, 'scripts', 'nudenet_detect.py');
const MODEL = process.env.NUDENET_MODEL ?? path.join(ROOT, 'models', 'detectors', 'nudenet_320n.onnx');
const CONF = Number(process.env.NUDENET_CONF ?? 0.25);
const IOU = Number(process.env.NUDENET_IOU ?? 0.45);

function summarise(detections) {
  if (!detections.length) return { label: 'safe', score: 1.0 };
  const exposed = detections.filter((d) => /_EXPOSED$/.test(d.label));
  if (exposed.length) {
    const top = exposed.reduce((a, b) => (a.score >= b.score ? a : b));
    return { label: `exposed_${top.label.toLowerCase().replace(/_exposed$/, '')}`, score: top.score };
  }
  const top = detections.reduce((a, b) => (a.score >= b.score ? a : b));
  return { label: `covered_${top.label.toLowerCase().replace(/_covered$/, '').replace(/^face_/, 'face_')}`, score: top.score };
}

function runPython(payload) {
  return new Promise((resolve, reject) => {
    const ps = spawn(PYTHON, [SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    ps.stdout.on('data', (d) => (stdout += d));
    ps.stderr.on('data', (d) => (stderr += d));
    ps.on('error', reject);
    ps.on('close', (code) => {
      if (code !== 0) return reject(new Error(`python exited ${code}: ${stderr.slice(0, 800)}`));
      try { resolve(JSON.parse(stdout)); } catch (e) { reject(new Error(`bad JSON from python: ${e.message}; stdout head: ${stdout.slice(0, 200)}`)); }
    });
    ps.stdin.end(JSON.stringify(payload));
  });
}

export async function runNudenet() {
  const images = await listImages();
  if (images.length === 0) {
    console.warn(`[${LIBRARY}] no images in ./images — drop files there first`);
    return { library: LIBRARY, results: [], loadMs: 0 };
  }

  const py = await runPython({ model: MODEL, images, conf: CONF, iou: IOU });
  console.log(`[${LIBRARY}] model ${path.basename(MODEL)} loaded in ${py.loadMs.toFixed(0)}ms`);

  const results = py.results.map((r) => {
    const top = summarise(r.detections);
    console.log(`[${LIBRARY}] ${r.file}  ${top.label}=${top.score.toFixed(3)}  (${r.detections.length} dets)  ${r.inferenceMs.toFixed(0)}ms`);
    return { file: r.file, inferenceMs: r.inferenceMs, top, raw: r.detections };
  });

  const out = { library: LIBRARY, model: MODEL, loadMs: py.loadMs, results };
  await writeResult(LIBRARY, out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runNudenet().catch((e) => { console.error(e); process.exit(1); });
}
