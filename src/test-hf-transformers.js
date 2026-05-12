import path from 'node:path';
import { listImages, writeResult, timeIt, basename, pickTopLabel, ROOT } from './utils.js';

const LIBRARY = 'hf-transformers';
// ONNX-converted Falconsai classifier, mirrored locally under models/hf/.
const MODEL = process.env.HF_MODEL ?? 'onnx-community/nsfw_image_detection-ONNX';
const LOCAL_MODELS_DIR = process.env.HF_LOCAL_MODELS ?? path.join(ROOT, 'models', 'hf');

export async function runHfTransformers() {
  const images = await listImages();
  if (images.length === 0) {
    console.warn(`[${LIBRARY}] no images in ./images — drop files there first`);
    return { library: LIBRARY, results: [], loadMs: 0 };
  }

  const { pipeline, env } = await import('@huggingface/transformers');
  env.localModelPath = LOCAL_MODELS_DIR.endsWith(path.sep) ? LOCAL_MODELS_DIR : LOCAL_MODELS_DIR + path.sep;
  env.allowRemoteModels = false;

  const dtype = process.env.HF_DTYPE ?? 'q8';
  const load = await timeIt(() => pipeline('image-classification', MODEL, { dtype }));
  const classify = load.value;
  console.log(`[${LIBRARY}] model ${MODEL} loaded in ${load.ms.toFixed(0)}ms`);

  const results = [];
  for (const file of images) {
    const t = await timeIt(() => classify(file));
    const top = pickTopLabel(t.value);
    results.push({ file: basename(file), inferenceMs: t.ms, top, raw: t.value });
    console.log(`[${LIBRARY}] ${basename(file)}  ${top?.label}=${top?.score.toFixed(3)}  ${t.ms.toFixed(0)}ms`);
  }

  const out = { library: LIBRARY, model: MODEL, loadMs: load.ms, results };
  await writeResult(LIBRARY, out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runHfTransformers().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
