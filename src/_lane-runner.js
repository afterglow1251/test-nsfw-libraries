import { writeResult } from './utils.js';

const [, , laneName, modulePath, fnName] = process.argv;

try {
  const mod = await import(modulePath);
  if (typeof mod[fnName] !== 'function') {
    throw new Error(`Lane module ${modulePath} does not export ${fnName}`);
  }
  await mod[fnName]();
} catch (e) {
  await writeResult(laneName, {
    library: laneName,
    ok: false,
    error: e?.message ?? String(e),
    results: [],
    loadMs: 0,
  });
  console.error(`[_lane-runner] ${laneName} failed: ${e?.message ?? e}`);
  process.exit(1);
}
