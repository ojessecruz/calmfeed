// AI engine status, asked from the offscreen document (through the service worker),
// and the text the popup and the options page show for each state.
import { t } from './i18n.js';

export async function engineStatus() {
  try {
    const r = await chrome.runtime.sendMessage({ target: 'sw', type: 'status' });
    if (!r) return { state: 'error', detail: 'The service worker did not respond.' };
    if (!r.state) return { state: 'error', detail: r.detail ?? r.error ?? 'Response without a state.' };
    return r;
  } catch (e) {
    return { state: 'error', detail: e.message };
  }
}

const WHY_WEBLLM = {
  'not-chrome': 'whyNotChrome',
  broken: 'whyBroken',
};
const why = (s) => (WHY_WEBLLM[s.nanoSkipped] ? t(WHY_WEBLLM[s.nanoSkipped]) : '');

export function describe(s) {
  if (s.engine === 'api') {
    return s.state === 'ready'
      ? { dot: 'ok', title: t('readyTitle', s.label), hint: t('apiReadyHint', s.providerLabel) }
      : { dot: 'warn', title: t('apiMissingTitle'), hint: s.detail ?? t('apiMissingHint') };
  }
  const label = s.label ?? t('modelGeneric');
  const nano = s.engine === 'nano';
  const pct = s.progress ? ` ${Math.round(s.progress * 100)}%` : '';

  switch (s.state) {
    case 'ready':
      return {
        dot: 'ok',
        title: t('readyTitle', label),
        hint: nano ? t('nanoReadyHint') : `${t('webllmReadyHint')} ${why(s)}`.trim(),
      };
    case 'downloadable':
      return {
        dot: 'warn',
        title: t('notDownloadedTitle', label),
        hint: nano ? t('nanoDownloadHint') : `${t('webllmDownloadHint', s.size ?? '~1 GB')} ${why(s)}`.trim(),
        action: t('downloadModel'),
      };
    case 'downloading':
      return { dot: 'warn', title: t('downloadingTitle', label) + pct, hint: t('downloadingHint') };
    case 'loading':
      return { dot: 'warn', title: t('loadingTitle', label) + pct, hint: t('loadingHint') };
    case 'unavailable':
      return { dot: 'bad', title: t('unavailableTitle'), hint: s.detail ?? t('unavailableHint') };
    default:
      return { dot: 'bad', title: t('modelErrorTitle'), hint: s.detail ?? '', action: s.engine === 'webllm' ? t('tryAgain') : null };
  }
}
