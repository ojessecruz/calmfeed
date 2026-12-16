// npm run build
// 1. downloads the WebLLM models' .wasm into models/ (first run only)
// 2. bundles src/offscreen.js (+ WebLLM + Anthropic SDK) into src/offscreen.bundle.js
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { prebuiltAppConfig } from '@mlc-ai/web-llm';
import { WEBLLM_MODELS, libFileName } from '../src/lib/webllm-model.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

for (const { id } of Object.values(WEBLLM_MODELS)) {
  const record = prebuiltAppConfig.model_list.find((m) => m.model_id === id);
  if (!record) throw new Error(`Model ${id} doesn't exist in this WebLLM version`);

  const libPath = join(root, 'models', libFileName(record.model_lib));
  if (!existsSync(libPath)) {
    console.log(`Downloading ${record.model_lib}`);
    const res = await fetch(record.model_lib);
    if (!res.ok) throw new Error(`Failed to download the .wasm: HTTP ${res.status}`);
    mkdirSync(dirname(libPath), { recursive: true });
    writeFileSync(libPath, Buffer.from(await res.arrayBuffer()));
  }
  console.log(`${id}: models/${libFileName(record.model_lib)}`);
}

await build({
  entryPoints: [join(root, 'src/offscreen.js')],
  outfile: join(root, 'src/offscreen.bundle.js'),
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  logLevel: 'info',
});
