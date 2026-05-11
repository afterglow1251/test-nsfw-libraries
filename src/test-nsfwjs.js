import * as tf from '@tensorflow/tfjs-node';
import * as nsfwjs from 'nsfwjs';
import { listImages, loadImageBuffer, writeResult, timeIt, basename, pickTopLabel } from './utils.js';

const LIBRARY = 'nsfwjs';

export async function runNsfwjs() {
  const images = await listImages();
  if (images.length === 0) {
    console.warn(`[${LIBRARY}] no images in ./images — drop files there first`);
    return { library: LIBRARY, results: [], loadMs: 0 };
  }

  const load = await timeIt(() => nsfwjs.load());
  const model = load.value;
  console.log(`[${LIBRARY}] model loaded in ${load.ms.toFixed(0)}ms`);

  const results = [];
  for (const file of images) {
    const buf = await loadImageBuffer(file);
    const t = await timeIt(async () => {
      const img = tf.node.decodeImage(buf, 3);
      try {
        return await model.classify(img);
      } finally {
        img.dispose();
      }
    });
    const top = pickTopLabel(t.value);
    results.push({ file: basename(file), inferenceMs: t.ms, top, raw: t.value });
    console.log(`[${LIBRARY}] ${basename(file)}  ${top?.label}=${top?.score.toFixed(3)}  ${t.ms.toFixed(0)}ms`);
  }

  const out = { library: LIBRARY, loadMs: load.ms, results };
  await writeResult(LIBRARY, out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runNsfwjs().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
