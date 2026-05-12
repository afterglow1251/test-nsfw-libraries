import * as tf from '@tensorflow/tfjs-node';
import path from 'node:path';
import { listImages, loadImageBuffer, writeResult, timeIt, basename, pickTopLabel, ROOT } from './utils.js';

const LIBRARY = 'tfjs-node';
// Local cached MobileNetV2 weights (see models/mobilenet_v2/). Override with TFJS_MODEL_URL=... to use a remote model.
const LOCAL_MODEL = path.join(ROOT, 'models', 'mobilenet_v2', 'model.json');
const MODEL_URL = process.env.TFJS_MODEL_URL ?? `file://${LOCAL_MODEL}`;
const CLASSES = ['Drawing', 'Hentai', 'Neutral', 'Porn', 'Sexy'];
const INPUT_SIZE = 224;

export async function runTfjsNode() {
  const images = await listImages();
  if (images.length === 0) {
    console.warn(`[${LIBRARY}] no images in ./images — drop files there first`);
    return { library: LIBRARY, results: [], loadMs: 0 };
  }

  const load = await timeIt(async () => {
    try {
      return await tf.loadGraphModel(MODEL_URL);
    } catch {
      return tf.loadLayersModel(MODEL_URL);
    }
  });
  const model = load.value;
  console.log(`[${LIBRARY}] model loaded in ${load.ms.toFixed(0)}ms (${MODEL_URL})`);

  const results = [];
  for (const file of images) {
    const buf = await loadImageBuffer(file);
    const t = await timeIt(async () => {
      return tf.tidy(() => {
        const decoded = tf.node.decodeImage(buf, 3);
        const resized = tf.image.resizeBilinear(decoded, [INPUT_SIZE, INPUT_SIZE]);
        const normalized = resized.toFloat().div(255).expandDims(0);
        const logits = model.predict(normalized);
        const data = logits.dataSync();
        return Array.from(data);
      });
    });
    const scored = t.value.map((score, i) => ({ label: CLASSES[i] ?? `class_${i}`, score }));
    const top = pickTopLabel(scored);
    results.push({ file: basename(file), inferenceMs: t.ms, top, raw: scored });
    console.log(`[${LIBRARY}] ${basename(file)}  ${top?.label}=${top?.score.toFixed(3)}  ${t.ms.toFixed(0)}ms`);
  }

  const out = { library: LIBRARY, modelUrl: MODEL_URL, loadMs: load.ms, results };
  await writeResult(LIBRARY, out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runTfjsNode().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
