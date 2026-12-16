// Models used when Gemini Nano isn't available (Dia, Arc, Brave...).
// The user picks one in the options: fast (default) or accurate.
export const WEBLLM_MODELS = {
  fast: { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 1.5B', size: '~1 GB' },
  accurate: { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 3B', size: '~2 GB' },
};

export const webllmModel = (key) => WEBLLM_MODELS[key] ?? WEBLLM_MODELS.fast;

// The models' .wasm libraries ship inside the extension (scripts/build.mjs downloads them),
// because the Chrome Web Store doesn't allow remotely loaded code.
export const libFileName = (modelLibUrl) => modelLibUrl.split('/').pop();
