export const DEFAULTS = {
  enabled: true,
  interests: '',
  avoid: 'politics, sports, celebrity gossip, outrage, memes, giveaways',
  strictness: 'balanced', // light | balanced | strict
  mode: 'collapse', // collapse | remove
  hideAds: true,
  webllmModel: 'fast', // fast | accurate (only when Gemini Nano isn't available)
  engine: 'local', // local (Gemini Nano / WebLLM) | api (the user's own key)
  apiProvider: 'anthropic', // anthropic | gemini | openai | openrouter
  apiModel: '', // empty = the provider's default model
  rememberKey: true, // false: the key lives only in memory (storage.session) and is gone when the browser closes
};

// Values saved by earlier versions (when the extension was in Portuguese).
const LEGACY = {
  strictness: { leve: 'light', medio: 'balanced', bruto: 'strict' },
  webllmModel: { rapido: 'fast', preciso: 'accurate' },
};

function upgrade(s) {
  const out = { ...s };
  for (const [key, map] of Object.entries(LEGACY)) if (map[out[key]]) out[key] = map[out[key]];
  return out;
}

// Rewrites legacy values in storage once (called by the service worker on startup).
export async function migrateSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(LEGACY));
  const patch = Object.fromEntries(Object.entries(upgrade(stored)).filter(([k, v]) => v !== stored[k]));
  if (Object.keys(patch).length) await chrome.storage.sync.set(patch);
}

export async function getSettings() {
  return upgrade({ ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) });
}

// API keys: { apiKeys: { anthropic: '...' } }
//   storage.local   → "remember the key": kept on disk in the browser profile, never synced
//   storage.session → "don't remember": memory only, cleared when the browser closes
// Both areas are restricted to the extension's own pages (see background.js);
// the script running on x.com can't read them.
async function readKeys(area) {
  const { apiKeys = {} } = await chrome.storage[area].get('apiKeys');
  return apiKeys;
}

async function writeKey(area, providerId, key) {
  const apiKeys = await readKeys(area);
  if (key) apiKeys[providerId] = key;
  else delete apiKeys[providerId];
  await chrome.storage[area].set({ apiKeys });
}

export async function getApiKey(providerId) {
  return (await readKeys('session'))[providerId] || (await readKeys('local'))[providerId] || '';
}

export async function keyLocation(providerId) {
  if ((await readKeys('session'))[providerId]) return 'session';
  if ((await readKeys('local'))[providerId]) return 'local';
  return null;
}

export async function saveApiKey(providerId, key, remember) {
  await writeKey(remember ? 'local' : 'session', providerId, key);
  await writeKey(remember ? 'session' : 'local', providerId, null);
}

export async function removeApiKey(providerId) {
  await writeKey('local', providerId, null);
  await writeKey('session', providerId, null);
}
