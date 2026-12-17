import { getApiKey, getSettings, migrateSettings } from './lib/settings.js';
import { apiLabelOf, provider } from './lib/provider-meta.js';
import { t } from './lib/i18n.js';

// Local AI doesn't run in workers, so it lives in an offscreen document.
// The service worker makes sure it exists, relays messages and handles what the
// offscreen document can't reach (keys in storage, permissions).
const OFFSCREEN_URL = 'src/offscreen.html';

// API keys live in storage.local/session. By default Chrome lets the script running in
// web pages (here, x.com) read storage.local: restrict it to the extension's own pages.
// Has to run every time the service worker starts.
for (const area of ['local', 'session']) {
  chrome.storage[area].setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch?.((e) =>
    console.warn(`[CalmFeed] could not restrict storage.${area}:`, e?.message),
  );
}
// New install: start the "Never show" list in the browser's language, so the examples
// match the language the model answers topics in.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'install') return;
  const { avoid } = await chrome.storage.sync.get('avoid');
  if (avoid === undefined) await chrome.storage.sync.set({ avoid: t('defaultAvoid') });
});

// Settings saved by the Portuguese versions (strictness "bruto", model "rapido"...).
migrateSettings().catch((e) => console.warn('[CalmFeed] settings migration failed:', e?.message));

let creating = null;

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  if (contexts.length) return;
  creating ??= chrome.offscreen
    .createDocument({
      url: OFFSCREEN_URL,
      reasons: ['WORKERS'],
      justification: 'Runs the AI model (on-device or through the user\'s API key) to classify tweets.',
    })
    .finally(() => (creating = null));
  await creating;
}

// "Your API key" mode: ready only with a saved key and permission to reach the API domain.
async function apiStatus(settings) {
  const p = provider(settings.apiProvider);
  const base = { engine: 'api', label: apiLabelOf(settings), providerLabel: p.label };
  if (!(await getApiKey(settings.apiProvider))) {
    const detail = settings.rememberKey ? undefined : t('keyNotKept');
    return { ...base, state: 'needs-key', detail };
  }
  if (!(await chrome.permissions.contains({ origins: [p.origin] }))) {
    return { ...base, state: 'needs-key', detail: t('hostNotGranted', new URL(p.origin.replace('/*', '')).host) };
  }
  return { ...base, state: 'ready' };
}

const RELAY = new Set(['classify', 'status', 'prepare']);

// Right after the offscreen document is created (or while it's still loading the model),
// a message can come back with no answer. Wait a moment and retry once before giving up.
async function relayToOffscreen(msg) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage(msg).catch((e) => ({ error: 'offscreen-unreachable', detail: e?.message }));
    if (res !== undefined && res?.error !== 'offscreen-unreachable') return res;
    console.warn(`[CalmFeed] offscreen did not answer "${msg.type}" (attempt ${attempt + 1})`, res?.detail ?? '');
    await new Promise((r) => setTimeout(r, 500));
  }
  return { error: 'offscreen-no-response', detail: 'The AI engine did not answer.' };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'sw') return;

  (async () => {
    if (RELAY.has(msg.type)) {
      // The offscreen document has no chrome.i18n: tell it the language topics should be in.
      const settings = { ...(await getSettings()), uiLanguage: chrome.i18n.getUILanguage() };
      if (settings.engine === 'api') {
        if (msg.type === 'status') return apiStatus(settings);
        if (msg.type === 'classify' && (await apiStatus(settings)).state !== 'ready') return { error: 'model-needs-key' };
      }
      const apiKey = settings.engine === 'api' ? await getApiKey(settings.apiProvider) : undefined;
      return relayToOffscreen({ ...msg, target: 'offscreen', settings, apiKey });
    }
    if (msg.type === 'openOptions') {
      await chrome.runtime.openOptionsPage();
      return { ok: true };
    }
    return { error: 'unknown-message' };
  })().then(sendResponse, (e) => sendResponse({ error: e?.message ?? String(e) }));

  return true;
});
