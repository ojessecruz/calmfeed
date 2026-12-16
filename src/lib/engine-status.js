// AI engine status, asked from the offscreen document (through the service worker),
// and the text the popup and the options page show for each state.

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
  'not-chrome': "Your browser doesn't have Gemini Nano, so CalmFeed uses its own model.",
  broken: 'Gemini Nano failed in this browser, so CalmFeed uses its own model.',
};

export function describe(s) {
  if (s.engine === 'api') {
    return s.state === 'ready'
      ? {
          dot: 'ok',
          title: `${s.label} ready`,
          hint: `Uses your key. Tweets are sent to the ${s.providerLabel} API to be classified, in batches of up to 10.`,
        }
      : { dot: 'warn', title: 'API key missing', hint: s.detail ?? 'Pick a provider and paste your key below.' };
  }
  const label = s.label ?? 'Model';
  const nano = s.engine === 'nano';
  const pct = s.progress ? ` ${Math.round(s.progress * 100)}%` : '';

  switch (s.state) {
    case 'ready':
      return {
        dot: 'ok',
        title: `${label} ready`,
        hint: nano
          ? "Chrome's built-in AI. No tweet leaves your computer."
          : `Runs on your GPU via WebGPU. No tweet leaves your computer. ${WHY_WEBLLM[s.nanoSkipped] ?? ''}`.trim(),
      };
    case 'downloadable':
      return {
        dot: 'warn',
        title: `${label} not downloaded yet`,
        hint: nano
          ? 'One-time download handled by Chrome. Needs 22 GB of free space.'
          : `One-time download of ${s.size ?? '~1 GB'}, stored in the browser. ${WHY_WEBLLM[s.nanoSkipped] ?? ''}`.trim(),
        action: 'Download model',
      };
    case 'downloading':
      return { dot: 'warn', title: `Downloading ${label}…${pct}`, hint: 'You can close this tab: the download keeps going.' };
    case 'loading':
      return { dot: 'warn', title: `Loading ${label}…${pct}`, hint: 'Moving the model onto the GPU.' };
    case 'unavailable':
      return {
        dot: 'bad',
        title: "This browser can't run local AI",
        hint: s.detail ?? 'Needs WebGPU: an up-to-date Chrome, Dia, Arc or Brave. Or use your own API key.',
      };
    default:
      return { dot: 'bad', title: 'Model error', hint: s.detail ?? '', action: s.engine === 'webllm' ? 'Try again' : null };
  }
}
