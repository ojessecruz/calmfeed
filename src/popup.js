import { getSettings } from './lib/settings.js';
import { describe, engineStatus } from './lib/engine-status.js';
import { localize, t } from './lib/i18n.js';

localize();

const $ = (id) => document.getElementById(id);

const settings = await getSettings();
$('enabled').checked = settings.enabled;
$('enabled').addEventListener('change', (e) => chrome.storage.sync.set({ enabled: e.target.checked }));
$('options').addEventListener('click', () => chrome.runtime.openOptionsPage());

async function loadModel() {
  const s = await engineStatus();
  const info = describe(s);
  $('model-dot').className = `dot ${info.dot}`;
  $('model-label').textContent = info.action ? t('openSettingsSuffix', info.title) : info.title;
}

async function loadStats() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let stats = null;
  try {
    stats = await chrome.tabs.sendMessage(tab.id, { type: 'cf-stats' });
  } catch {
    // a tab that isn't x.com
  }
  const ok = stats?.onHome;
  $('stats').hidden = !ok;
  $('stats-title').hidden = !ok;
  $('stats-empty').hidden = !!ok;
  if (ok) {
    $('hidden').textContent = stats.hidden;
    $('analyzed').textContent = stats.analyzed;
  }
}

loadModel();
loadStats();
setInterval(() => {
  loadModel();
  loadStats();
}, 1500);
