import { getApiKey, getSettings, keyLocation, removeApiKey, saveApiKey } from './lib/settings.js';
import { PROVIDERS, provider } from './lib/provider-meta.js';
import { LANG, splitList } from './lib/classifier.js';
import { describe, engineStatus } from './lib/engine-status.js';
import { localize, t } from './lib/i18n.js';

const $ = (id) => document.getElementById(id);
localize();

// Version loaded by the browser (not the one on disk): shows whether the extension was reloaded.
$('version').textContent = `v${chrome.runtime.getManifest().version}`;

const STRICTNESS_HINTS = { light: t('hintLight'), balanced: t('hintBalanced'), strict: t('hintStrict') };
const ENGINE_HINTS = { local: t('hintEngineLocal'), api: t('hintEngineApi') };

let settings = await getSettings();

// ---------- saving ----------

let savedTimer;
async function save(patch) {
  settings = { ...settings, ...patch };
  await chrome.storage.sync.set(patch);
  $('saved').classList.add('show');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => $('saved').classList.remove('show'), 1200);
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// Checks the radio that matches the current setting and calls onChange on every change.
function bindRadios(name, onChange) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((input) => {
    input.checked = input.value === settings[name];
    input.addEventListener('change', () => onChange(input.value));
  });
}

// ---------- on/off ----------

function renderEnabled() {
  $('enabled').checked = settings.enabled;
  $('enabled-label').textContent = t(settings.enabled ? 'on' : 'off');
}
$('enabled').addEventListener('change', (e) => {
  save({ enabled: e.target.checked });
  renderEnabled();
});
// The popup and the pill on x.com can toggle it too.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.enabled) {
    settings.enabled = changes.enabled.newValue;
    renderEnabled();
  }
});
renderEnabled();

// ---------- filter ----------

// Tag input backed by the same comma-separated string the classifier reads.
function chipInput(root, key) {
  const input = root.querySelector('input');
  let items = splitList(settings[key] ?? '');

  const commit = () => save({ [key]: items.join(', ') });

  function render() {
    root.querySelectorAll('.chip').forEach((chip) => chip.remove());
    for (const item of items) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.append(item);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'chip-x';
      remove.textContent = '×';
      remove.setAttribute('aria-label', t('chipRemove', item));
      remove.addEventListener('click', () => {
        items = items.filter((i) => i !== item);
        render();
        commit();
        input.focus();
      });
      chip.append(remove);
      root.insertBefore(chip, input);
    }
    input.placeholder = items.length ? t('chipAdd') : root.dataset.placeholder;
  }

  function addFrom(text) {
    const known = new Set(items.map((i) => i.toLowerCase()));
    const fresh = splitList(text).filter((t) => !known.has(t.toLowerCase()));
    input.value = '';
    if (!fresh.length) return;
    items = [...items, ...fresh].slice(0, 30);
    render();
    commit();
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      e.preventDefault();
      addFrom(input.value);
    } else if (e.key === 'Backspace' && !input.value && items.length) {
      items = items.slice(0, -1);
      render();
      commit();
    }
  });
  input.addEventListener('paste', (e) => {
    const text = e.clipboardData.getData('text');
    if (!/[,;\n|]/.test(text)) return;
    e.preventDefault();
    addFrom(text);
  });
  input.addEventListener('blur', () => input.value.trim() && addFrom(input.value));
  root.addEventListener('mousedown', (e) => {
    if (e.target === root) {
      e.preventDefault();
      input.focus();
    }
  });

  render();
  // Adds whatever is typed but not yet confirmed (used before testing a tweet).
  return { flush: () => input.value.trim() && addFrom(input.value) };
}

const interests = chipInput($('interests'), 'interests');
const avoid = chipInput($('avoid'), 'avoid');

bindRadios('strictness', (value) => {
  $('strictness-hint').textContent = STRICTNESS_HINTS[value];
  save({ strictness: value });
});
$('strictness-hint').textContent = STRICTNESS_HINTS[settings.strictness];

// ---------- display ----------

bindRadios('mode', (value) => save({ mode: value }));
$('hideAds').checked = settings.hideAds;
$('hideAds').addEventListener('change', (e) => save({ hideAds: e.target.checked }));

// ---------- AI engine ----------

async function renderKeyStatus() {
  const key = await getApiKey(settings.apiProvider);
  const where = await keyLocation(settings.apiProvider);
  $('remove-key').hidden = !key;
  $('save-key').textContent = t(key ? 'replace' : 'save');
  $('key-status').textContent = !key
    ? t('noKey', provider(settings.apiProvider).label)
    : t(where === 'session' ? 'keySession' : 'keySaved', key.slice(-4));
}

// Tells the x.com script the key changed, without passing the key.
const nudgeTimeline = () => chrome.storage.sync.set({ keyRev: Date.now() });

function renderEngine() {
  const api = settings.engine === 'api';
  $('engine-hint').textContent = ENGINE_HINTS[settings.engine] ?? '';
  $('api-fields').hidden = !api;
  if (!api) return;
  const p = provider(settings.apiProvider);
  $('apiModel').value = settings.apiModel;
  $('apiModel').placeholder = p.defaultModel;
  $('api-models').replaceChildren(...p.models.map((m) => Object.assign(document.createElement('option'), { value: m })));
  $('key-link').href = p.keyUrl;
  $('apiKey').placeholder = p.keyPrefix ? `${p.keyPrefix}…` : t('pasteKey');
  $('key-safety').textContent = t('recommended', t(`safety_${settings.apiProvider}`));
  $('rememberKey').checked = settings.rememberKey;
  renderKeyStatus();
}

bindRadios('engine', async (value) => {
  await save({ engine: value });
  renderEngine();
  refreshModel();
});
bindRadios('apiProvider', async (value) => {
  // Each provider has its own model names: reset to the default.
  await save({ apiProvider: value, apiModel: '' });
  renderEngine();
  refreshModel();
});
bindRadios('webllmModel', async (value) => {
  await save({ webllmModel: value });
  refreshModel();
});

const saveApiModel = debounce(async (value) => {
  await save({ apiModel: value.trim() });
  refreshModel();
}, 500);
$('apiModel').addEventListener('input', (e) => saveApiModel(e.target.value));

async function saveKey() {
  const p = provider(settings.apiProvider);
  const key = $('apiKey').value.trim();
  if (!key) return $('apiKey').focus();
  // Permission for the API domain is requested here, still inside the click.
  const granted = await chrome.permissions.request({ origins: [p.origin] });
  if (!granted) {
    $('key-status').textContent = t('noAccess', new URL(p.origin.replace('/*', '')).host);
    return;
  }
  await saveApiKey(settings.apiProvider, key, settings.rememberKey);
  $('apiKey').value = '';
  nudgeTimeline();
  await renderKeyStatus();
  refreshModel();
}
$('save-key').addEventListener('click', saveKey);
$('apiKey').addEventListener('keydown', (e) => e.key === 'Enter' && saveKey());

$('remove-key').addEventListener('click', async () => {
  await removeApiKey(settings.apiProvider);
  nudgeTimeline();
  await renderKeyStatus();
  refreshModel();
});

// Toggling this moves already-saved keys to the new place (disk <-> memory).
$('rememberKey').addEventListener('change', async (e) => {
  const remember = e.target.checked;
  await save({ rememberKey: remember });
  for (const id of Object.keys(PROVIDERS)) {
    const key = await getApiKey(id);
    if (key) await saveApiKey(id, key, remember);
  }
  await renderKeyStatus();
});

renderEngine();

// ---------- engine status ----------

let current = { state: 'error' };
let progressText = '';

function render() {
  const info = describe(current);
  const busy = current.state === 'downloading' || current.state === 'loading';
  $('model-dot').className = `dot ${info.dot}`;
  $('model-label').textContent = info.title;
  $('model-hint').textContent = busy && progressText ? progressText : info.hint;
  $('download').hidden = !info.action;
  $('download').textContent = info.action ?? '';
  $('progress').hidden = !busy;
  if (busy) $('progress').value = current.progress ?? 0;
  $('test').disabled = current.state !== 'ready';
  $('model-choice').hidden = settings.engine === 'api' || current.engine !== 'webllm';
}

async function refreshModel() {
  current = await engineStatus();
  render();
}

// WebLLM download/load progress, sent by the offscreen document.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'cf-progress') return;
  if (msg.loading) {
    current = { ...current, state: current.state === 'downloadable' ? 'downloading' : current.state, progress: msg.progress };
    progressText = msg.text ?? '';
    render();
  } else {
    progressText = '';
    refreshModel();
  }
});

$('download').addEventListener('click', async () => {
  $('download').disabled = true;
  try {
    if (current.engine === 'nano') {
      // The click counts as the user activation Chrome requires to download Nano.
      current = { ...current, state: 'downloading', progress: 0 };
      render();
      const session = await LanguageModel.create({
        ...LANG,
        monitor(m) {
          m.addEventListener('downloadprogress', (e) => {
            current = { ...current, progress: e.loaded };
            render();
          });
        },
      });
      session.destroy();
    } else {
      await chrome.runtime.sendMessage({ target: 'sw', type: 'prepare' });
    }
  } catch (e) {
    $('model-hint').textContent = t('downloadFailed', e.message);
  } finally {
    $('download').disabled = false;
    refreshModel();
  }
});

await refreshModel();
setInterval(refreshModel, 2000);

// ---------- try it ----------

// Known error codes get a translated message; anything else shows the technical detail.
function errorText(r) {
  if (!r) return t('noResponse');
  const known = chrome.i18n.getMessage(`err_${r.error.replace(/-/g, '_')}`);
  return known || r.detail || r.error;
}

async function runTest() {
  const text = $('test-text').value.trim();
  if (!text) return $('test-text').focus();
  if ($('test').disabled) return;

  const out = $('test-result');
  out.textContent = t('thinking');
  $('test').disabled = true;
  try {
    // Make sure the test uses what's typed right now, even if not confirmed with Enter.
    interests.flush();
    avoid.flush();
    const started = performance.now();
    const r = await chrome.runtime.sendMessage({
      target: 'sw',
      type: 'classify',
      tweet: { id: `test-${Date.now()}`, text },
    });
    const ms = Math.round(performance.now() - started);
    if (!r || r.error) throw new Error(errorText(r));

    out.replaceChildren();
    const badge = document.createElement('span');
    badge.className = `verdict ${r.relevant ? 'keep' : 'hide'}`;
    badge.textContent = t(r.relevant ? 'verdictShows' : 'verdictHidden');
    const detail = document.createElement('span');
    detail.textContent = `${r.topic || t('noTopic')} · ${ms} ms · ${r.model ?? r.engine}`;
    // What the model answered, to explain the decision.
    const why = document.createElement('div');
    why.className = 'faint';
    why.style.cssText = 'flex-basis:100%;font-size:12px';
    const c = r.raw ?? {};
    why.textContent = t('whyLine', c.topic || '–', c.avoid ?? t('none'), c.interest ?? t('none'), t(c.professional ? 'yes' : 'no'));
    out.append(badge, detail, why);
  } catch (e) {
    out.textContent = t('errorPrefix', e.message);
  } finally {
    $('test').disabled = current.state !== 'ready';
  }
}
$('test').addEventListener('click', runTest);
$('test-text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    runTest();
  }
});
