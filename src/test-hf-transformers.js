import { listImages, writeResult, timeIt, basename, pickTopLabel } from './utils.js';

const LIBRARY = 'hf-transformers';
// Falconsai/nsfw_image_detection is the canonical small NSFW classifier on HF Hub.
const MODEL = process.env.HF_MODEL ?? 'Falconsai/nsfw_image_detection';

export async function runHfTransformers() {
  const images = await listImages();
  if (images.length === 0) {
    console.warn(`[${LIBRARY}] no images in ./images — drop files there first`);
    return { library: LIBRARY, results: [], loadMs: 0 };
  }

  const { pipeline } = await import('@huggingface/transformers');

  const load = await timeIt(() => pipeline('image-classification', MODEL));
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
