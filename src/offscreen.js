// Offscreen document: where the AI runs. Engines:
//   - the user's API key, if they chose "Your API key"
//   - Gemini Nano, on the official Google Chrome when the model is available
//   - WebLLM (Qwen 2.5 via WebGPU) in every other case
// scripts/build.mjs bundles this file into offscreen.bundle.js.
import { MLCEngine, hasModelInCache, prebuiltAppConfig } from '@mlc-ai/web-llm';
import {
  batchPrompt,
  buildBatchSchema,
  buildSchema,
  decide,
  parseFields,
  isGoogleChrome,
  nanoAvailability,
  nanoClassify,
  nanoCreateBase,
  parseResult,
  settingsKey,
  systemPrompt,
  tweetPrompt,
} from './lib/classifier.js';
import { WEBLLM_MODELS, libFileName, webllmModel } from './lib/webllm-model.js';
import { apiLabelOf, apiModelOf } from './lib/provider-meta.js';
import { callProvider } from './lib/providers.js';

const NANO_BROKEN_KEY = 'cf:nano-broken';
const IDLE_UNLOAD_MS = 15 * 60_000; // frees video memory after 15 idle minutes
const CACHE_MAX = 5000;

class EngineError extends Error {
  constructor(code, detail) {
    super(detail ?? code);
    this.code = code;
  }
}

// Queue: one prompt at a time, in timeline order.
let chain = Promise.resolve();
function enqueue(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

// ---------- engine choice ----------

// If Gemini Nano fails to open a session, don't try again on this browser version.
const nanoBroken = () => localStorage.getItem(NANO_BROKEN_KEY) === navigator.userAgent;

async function pickEngine(settings) {
  if (settings?.engine === 'api') return { engine: 'api' };
  if (isGoogleChrome() && !nanoBroken()) {
    const state = await nanoAvailability();
    if (state === 'available' || state === 'downloadable' || state === 'downloading') return { engine: 'nano', state };
  }
  return { engine: 'webllm' };
}

// ---------- Gemini Nano ----------

const nano = { base: null, key: null, building: null };

async function nanoBase(settings) {
  const key = settingsKey(settings);
  if (nano.base && nano.key === key) return nano.base;
  if (nano.building?.key === key) return nano.building.promise;

  const promise = (async () => {
    const state = await nanoAvailability();
    // "downloadable"/"downloading" need a user click on the options page.
    if (state !== 'available') throw new EngineError(`model-${state}`);
    let session;
    try {
      session = await nanoCreateBase(settings);
    } catch (e) {
      localStorage.setItem(NANO_BROKEN_KEY, navigator.userAgent);
      console.warn('[CalmFeed] Gemini Nano failed to open a session; using WebLLM from now on.', e.message);
      throw Object.assign(e, { nanoBroken: true });
    }
    nano.base?.destroy();
    nano.base = session;
    nano.key = key;
    return session;
  })();

  nano.building = { key, promise };
  try {
    return await promise;
  } finally {
    if (nano.building?.promise === promise) nano.building = null;
  }
}

// ---------- WebLLM ----------

const appConfig = {
  model_list: Object.values(WEBLLM_MODELS).map(({ id }) => {
    const record = prebuiltAppConfig.model_list.find((m) => m.model_id === id);
    return { ...record, model_lib: chrome.runtime.getURL(`models/${libFileName(record.model_lib)}`) };
  }),
};

// A single engine; switching models is a reload() on it.
const web = {
  engine: null,
  loaded: null, // id of the model loaded on the GPU
  loading: null, // promise of the load in progress
  loadingModel: null,
  downloading: false,
  progress: 0,
  text: '',
  error: null,
  idle: null,
};

let gpuOk;
async function webgpuOk() {
  if (gpuOk === undefined) {
    try {
      gpuOk = !!(navigator.gpu && (await navigator.gpu.requestAdapter()));
    } catch {
      gpuOk = false;
    }
  }
  return gpuOk;
}

const webllmCached = (id) => hasModelInCache(id, appConfig).catch(() => false);

let lastBroadcast = 0;
function broadcast(force = false) {
  const now = Date.now();
  if (!force && now - lastBroadcast < 250) return;
  lastBroadcast = now;
  chrome.runtime
    .sendMessage({ type: 'cf-progress', progress: web.progress, text: web.text, loading: !!web.loading, error: web.error })
    .catch(() => {}); // nobody listening (options page closed)
}

async function loadWebllm(id) {
  if (web.engine && web.loaded === id) return web.engine;
  if (web.loading) {
    if (web.loadingModel === id) return web.loading;
    await web.loading.catch(() => {});
    return loadWebllm(id);
  }
  if (!(await webgpuOk())) throw new EngineError('model-unavailable', 'WebGPU is not available in this browser');

  web.engine ??= new MLCEngine({
    appConfig,
    initProgressCallback: (r) => {
      web.progress = r.progress;
      web.text = r.text;
      broadcast();
    },
  });
  web.downloading = !(await webllmCached(id));
  web.loadingModel = id;
  web.loaded = null;
  web.error = null;
  web.progress = 0;
  web.loading = web.engine
    .reload(id)
    .then(() => {
      web.loaded = id;
      return web.engine;
    })
    .catch((e) => {
      web.error = e?.message ?? String(e);
      throw new EngineError('model-error', web.error);
    })
    .finally(() => {
      web.loading = null;
      web.loadingModel = null;
      web.downloading = false;
      broadcast(true);
    });
  return web.loading;
}

function touchIdle() {
  clearTimeout(web.idle);
  web.idle = setTimeout(
    () =>
      enqueue(async () => {
        if (!web.loaded) return;
        await web.engine.unload();
        web.loaded = null;
      }),
    IDLE_UNLOAD_MS,
  );
}

async function webllmClassify(tweet, settings) {
  const { id } = webllmModel(settings.webllmModel);
  if (web.loaded !== id) {
    if (web.loading && web.downloading) throw new EngineError('model-downloading');
    // Download only on a "Download model" click in the options.
    if (!web.loading && !(await webllmCached(id))) throw new EngineError('model-downloadable');
    await loadWebllm(id);
  }
  touchIdle();
  const reply = await web.engine.chat.completions.create({
    messages: [
      { role: 'system', content: systemPrompt(settings) },
      { role: 'user', content: tweetPrompt(tweet) },
    ],
    temperature: 0,
    max_tokens: 96,
    response_format: { type: 'json_object', schema: JSON.stringify(buildSchema(settings)) },
  });
  return parseResult(reply.choices[0].message.content);
}

// ---------- API (the user's key) ----------
// Groups tweets that arrive together (timeline scrolling) into batches of up to 10 per call:
// faster and cheaper than one at a time. Skips the local models' queue.

const BATCH_MAX = 10;
const BATCH_WAIT_MS = 150;
const batch = { items: [], timer: null };

function apiClassify(tweet, settings, apiKey) {
  return new Promise((resolve, reject) => {
    batch.items.push({ tweet, settings, apiKey, resolve, reject });
    if (batch.items.length >= BATCH_MAX) flushBatch();
    else batch.timer ??= setTimeout(flushBatch, BATCH_WAIT_MS);
  });
}

function flushBatch() {
  clearTimeout(batch.timer);
  batch.timer = null;
  while (batch.items.length) runBatch(batch.items.splice(0, BATCH_MAX));
}

async function runBatch(items) {
  const { settings, apiKey } = items.at(-1); // most recent settings in the batch
  try {
    const json = await callProvider({
      providerId: settings.apiProvider,
      apiKey,
      model: apiModelOf(settings),
      system: systemPrompt(settings),
      user: batchPrompt(items.map((x) => x.tweet)),
      schema: buildBatchSchema(settings),
    });
    const byIndex = new Map((json.results ?? []).map((r) => [r.i, r]));
    items.forEach((item, n) => {
      const r = byIndex.get(n + 1);
      if (r) item.resolve(parseFields(r));
      else item.reject(new EngineError('classify-failed', 'The API did not return this tweet.'));
    });
  } catch (e) {
    const err = e.code ? new EngineError(e.code, e.message) : new EngineError('api-error', e.message);
    items.forEach((item) => item.reject(err));
  }
}

// ---------- classification ----------

async function classifyOnce(tweet, settings, apiKey) {
  const { engine } = await pickEngine(settings);
  if (engine === 'api') return { ...(await apiClassify(tweet, settings, apiKey)), engine: 'api' };
  if (engine === 'nano') {
    try {
      return { ...(await nanoClassify(await nanoBase(settings), tweet, buildSchema(settings))), engine: 'nano' };
    } catch (e) {
      if (!e.nanoBroken) throw e;
      // Nano broke while opening a session: fall back to WebLLM.
    }
  }
  return { ...(await webllmClassify(tweet, settings)), engine: 'webllm' };
}

const cache = new Map();

// The cache keeps the raw classification; the decision (which depends on strictness) is redone on every request.
async function handleClassify({ tweet, settings, apiKey }) {
  const { engine } = await pickEngine(settings);
  const model =
    engine === 'api' ? `api:${settings.apiProvider}:${apiModelOf(settings)}` : engine === 'nano' ? 'nano' : webllmModel(settings.webllmModel).id;
  const key = `${model}|${settingsKey(settings)}|${tweet.id}`;
  let c = cache.get(key);
  if (!c) {
    // The API has its own queue (batches); local models process one at a time.
    c = engine === 'api' ? await classifyOnce(tweet, settings, apiKey) : await enqueue(() => classifyOnce(tweet, settings));
    cache.set(key, c);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  const label = c.engine === 'api' ? apiLabelOf(settings) : c.engine === 'nano' ? 'Gemini Nano' : webllmModel(settings.webllmModel).label;
  return { ...decide(c, settings.strictness, settings), engine: c.engine, model: label, raw: c };
}

// ---------- status (for the popup and options page) ----------

async function status({ settings }) {
  const pick = await pickEngine(settings);
  if (pick.engine === 'api') return { engine: 'api', label: apiLabelOf(settings), state: 'ready' }; // key and permission: checked by the service worker
  if (pick.engine === 'nano') {
    return { engine: 'nano', label: 'Gemini Nano', state: pick.state === 'available' ? 'ready' : pick.state };
  }
  const model = webllmModel(settings.webllmModel);
  const base = {
    engine: 'webllm',
    label: model.label,
    size: model.size,
    nanoSkipped: isGoogleChrome() ? 'broken' : 'not-chrome',
  };
  if (!(await webgpuOk())) return { ...base, state: 'unavailable', detail: 'WebGPU is not available in this browser' };
  if (web.loaded === model.id) return { ...base, state: 'ready', loaded: true };
  if (web.loading && web.loadingModel === model.id) {
    return { ...base, state: web.downloading ? 'downloading' : 'loading', progress: web.progress, text: web.text };
  }
  if (web.error) return { ...base, state: 'error', detail: web.error };
  return { ...base, state: (await webllmCached(model.id)) ? 'ready' : 'downloadable' };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;

  let work;
  if (msg.type === 'classify') work = handleClassify(msg);
  else if (msg.type === 'status') work = status(msg);
  else if (msg.type === 'prepare') {
    // Responds right away; progress arrives as "cf-progress" messages.
    loadWebllm(webllmModel(msg.settings.webllmModel).id).catch(() => {});
    work = Promise.resolve({ ok: true });
  } else return;

  work.then(sendResponse, (e) => sendResponse({ error: e.code ?? 'classify-failed', detail: e.message }));
  return true;
});
