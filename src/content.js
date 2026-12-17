// CalmFeed: runs inside x.com, reads the timeline's tweets and hides what the AI
// (via service worker -> offscreen document) marks as off-topic.
(() => {
  const DEFAULTS = { enabled: true, mode: 'collapse', hideAds: true, interests: '', avoid: '', strictness: 'balanced' };
  const AD_LABELS = new Set(['Ad', 'Promoted', 'Anúncio', 'Promovido', 'Patrocinado']);
  const MODEL_RETRY_MS = 20_000;
  const ERROR_RETRY_MS = 3_000;
  const MAX_FAILURES = 2; // per tweet; after that it just shows
  const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;

  let settings = { ...DEFAULTS };
  let model = 'ok'; // ok | model-downloadable | model-downloading | model-unavailable | model-unsupported
  let dead = false; // extension reloaded: this script is orphaned

  const verdicts = new Map(); // tweetId -> { relevant, topic }
  const revealed = new Set(); // tweets the user asked to see anyway
  const inflight = new Set();
  const failures = new Map(); // tweetId -> failed attempts (transient errors)
  let retryTimer = null;
  const stats = { analyzed: 0, hidden: 0 };

  let settingsRev = 0; // bumps when interests/strictness change (drops verdicts)
  let scanRev = 0; // bumps to force re-evaluating every cell

  const root = document.documentElement;
  const onHome = () => location.pathname === '/home';
  const active = () => !dead && settings.enabled && onHome();

  // ---------- reading a tweet ----------
  // X has two front-ends live:
  //   new (Tailwind): ul > li > div[role=article][data-href], with aria-labelledby
  //                   pointing to "-promoted", "-social", "-author", "-text", "-attachments" parts
  //   old:            cellInnerDiv > article[data-testid=tweet]

  const clean = (s) => (s ?? '').replace(/\n?(Show more|Mostrar mais)\s*$/i, '').trim();
  const altsIn = (el) =>
    [...(el?.querySelectorAll('img[alt]') ?? [])]
      .map((img) => img.alt)
      .filter((alt) => alt && !['Image', 'Imagem'].includes(alt) && !/^@|^(Square|Circle) profile|^Foto do perfil/i.test(alt))
      .join(' | ');

  function findPosts() {
    const modern = [...document.querySelectorAll('main div[role="article"][data-href]')].filter(
      (p) => !p.parentElement?.closest('div[role="article"]'), // skip tweets quoted inside another one
    );
    if (modern.length) return modern;
    return [...document.querySelectorAll('article[data-testid="tweet"]')];
  }

  const cellOf = (post) =>
    post.closest('[data-testid="cellInnerDiv"]') ?? (post.parentElement?.tagName === 'LI' ? post.parentElement : post.parentElement);

  function modernParts(post) {
    const parts = {};
    for (const ref of (post.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
      const name = ref.split('-').slice(1).join('-');
      if (name) parts[name] = document.getElementById(ref);
    }
    return parts;
  }

  function tweetId(post) {
    const href = post.getAttribute('data-href') ?? post.querySelector('a[href*="/status/"] time')?.closest('a')?.getAttribute('href');
    return href?.match(/\/status\/(\d+)/)?.[1] ?? null;
  }

  function isAd(post) {
    if (post.hasAttribute('data-href')) return !!modernParts(post).promoted?.innerText.trim();
    for (const span of post.querySelectorAll('span')) {
      if (AD_LABELS.has(span.textContent.trim())) return true;
    }
    return false;
  }

  function tweetData(post, id) {
    if (post.hasAttribute('data-href')) {
      const p = modernParts(post);
      return {
        id,
        author: (p.author?.innerText ?? '').replace(/\s+/g, ' ').trim(),
        context: p.social?.innerText.trim() ?? '',
        text: clean(p.text?.innerText),
        quote: clean(p.attachments?.innerText).slice(0, 600),
        media: altsIn(p.attachments),
      };
    }
    const texts = [...post.querySelectorAll('[data-testid="tweetText"]')].map((el) => el.innerText.trim()).filter(Boolean);
    return {
      id,
      author: (post.querySelector('[data-testid="User-Name"]')?.innerText ?? '').split('\n').filter(Boolean).slice(0, 2).join(' '),
      context: post.querySelector('[data-testid="socialContext"]')?.innerText.trim() ?? '',
      text: texts[0] ?? '',
      quote: texts.slice(1).join('\n'),
      media: altsIn(post.querySelector('[data-testid="tweetPhoto"]')?.parentElement),
    };
  }

  // ---------- visual state of each cell ----------

  function setState(cell, state, info = {}) {
    cell.dataset.cf = state;
    let ph = cell.querySelector(':scope > .cf-ph');
    if (state !== 'hidden') return;
    if (!ph) {
      ph = document.createElement('div');
      ph.className = 'cf-ph';
      ph.innerHTML = '<span class="cf-ph-label"></span><button type="button" class="cf-ph-show"></button>';
      ph.querySelector('.cf-ph-show').textContent = t('show');
      cell.prepend(ph);
    }
    ph.dataset.id = info.id ?? '';
    const topic = info.topic === 'ad' ? t('topicAd') : info.topic;
    ph.querySelector('.cf-ph-label').textContent = topic ? `${t('hiddenBy')} · ${topic}` : t('hiddenBy');
  }

  function applyVerdict(cell, id) {
    const v = verdicts.get(id);
    if (!v || v.relevant || revealed.has(id)) setState(cell, revealed.has(id) ? 'revealed' : 'shown');
    else setState(cell, 'hidden', { id, topic: v.topic });
  }

  function cellsFor(id) {
    return document.querySelectorAll(`[data-cf-id="${id}"]`);
  }

  // ---------- classification ----------

  async function request(tweet) {
    if (inflight.has(tweet.id)) return;
    inflight.add(tweet.id);
    const rev = settingsRev;
    let result;
    try {
      result = await chrome.runtime.sendMessage({ target: 'sw', type: 'classify', tweet });
    } catch (e) {
      // "Extension context invalidated": the extension was reloaded.
      if (String(e?.message).includes('context invalidated')) return die();
      result = { error: String(e?.message ?? e) };
    } finally {
      inflight.delete(tweet.id);
    }
    if (rev !== settingsRev) return;

    if (!result || result.error) {
      const code = result?.error ?? 'no-response';
      if (code.startsWith('model-')) blockModel(code);
      else {
        console.warn('[CalmFeed] failed to classify', tweet.id, code, result?.detail ?? '');
        failures.set(tweet.id, (failures.get(tweet.id) ?? 0) + 1);
        scheduleRetry();
      }
      // No verdict means the tweet shows (never hide because of an error).
      cellsFor(tweet.id).forEach((cell) => setState(cell, 'shown'));
      return;
    }

    model = 'ok';
    verdicts.set(tweet.id, result);
    stats.analyzed++;
    if (!result.relevant) stats.hidden++;
    cellsFor(tweet.id).forEach((cell) => applyVerdict(cell, tweet.id));
    renderPill();
  }

  // Transient error (engine still starting, network): rescan soon; tweets without a
  // verdict are requested again, up to MAX_FAILURES times each.
  function scheduleRetry() {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      scanRev++;
      schedule();
    }, ERROR_RETRY_MS);
  }

  function blockModel(code) {
    if (model === code) return;
    model = code;
    renderPill();
    setTimeout(() => {
      model = 'ok';
      scanRev++;
      schedule();
    }, MODEL_RETRY_MS);
  }

  // ---------- timeline scan ----------

  function handle(article) {
    const cell = cellOf(article);
    if (!cell) return;
    const id = tweetId(article);
    const key = `${scanRev}:${id ?? 'noid'}`;
    if (cell.dataset.cfKey === key) return;
    cell.dataset.cfKey = key;

    if (!id) {
      // No status link with a timestamp: almost always an ad.
      if (settings.hideAds && isAd(article)) setState(cell, 'hidden', { topic: 'ad' });
      else setState(cell, 'shown');
      return;
    }

    cell.dataset.cfId = id;
    if (verdicts.has(id) || revealed.has(id)) return applyVerdict(cell, id);
    if (model !== 'ok' || (failures.get(id) ?? 0) >= MAX_FAILURES) return setState(cell, 'shown');

    setState(cell, 'pending');
    request(tweetData(article, id));
  }

  function scan() {
    root.classList.toggle('cf-on', active());
    root.classList.toggle('cf-remove', settings.mode === 'remove');
    renderPill();
    if (!active()) return;
    findPosts().forEach(handle);
  }

  let scheduled = false;
  function schedule() {
    if (scheduled || dead) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  }

  // ---------- floating pill ----------

  let pill = null;
  function renderPill() {
    if (dead || !onHome()) return pill?.remove();
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'cf-pill';
      pill.type = 'button';
      pill.innerHTML = '<span class="cf-dot"></span><b>CalmFeed</b><span class="cf-info"></span>';
      pill.addEventListener('click', onPillClick);
    }
    if (!pill.isConnected) document.body.append(pill);

    const needsModel = settings.enabled && model !== 'ok';
    pill.dataset.state = !settings.enabled ? 'off' : needsModel ? 'warn' : 'on';
    pill.querySelector('.cf-info').textContent = !settings.enabled
      ? t('pillOff')
      : needsModel
        ? t(MODEL_LABELS[model] ?? 'pillModelUnavailable')
        : stats.analyzed
          ? t('pillHidden', stats.hidden)
          : t('pillOn');
    pill.title = t(needsModel ? 'pillTitleModel' : 'pillTitleToggle');
  }

  const MODEL_LABELS = {
    'model-downloadable': 'pillDownloadModel',
    'model-downloading': 'pillDownloading',
    'model-unavailable': 'pillUnavailable',
    'model-unsupported': 'pillUnavailable',
    'model-error': 'pillModelError',
    'model-needs-key': 'pillNeedsKey',
    'model-bad-key': 'pillBadKey',
  };

  function onPillClick() {
    if (settings.enabled && model !== 'ok') {
      chrome.runtime.sendMessage({ target: 'sw', type: 'openOptions' }).catch(() => {});
      return;
    }
    chrome.storage.sync.set({ enabled: !settings.enabled });
  }

  // ---------- events ----------

  document.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest?.('.cf-ph-show');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const ph = btn.closest('.cf-ph');
      const cell = ph.parentElement;
      if (ph.dataset.id) revealed.add(ph.dataset.id);
      setState(cell, 'revealed');
    },
    true,
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (dead) return;
    if (area !== 'sync') return;
    if (changes.keyRev && Object.keys(changes).length === 1) {
      // Key saved or removed in the options (this script never reads the key, it only gets the nudge):
      // retry tweets that were left unclassified.
      model = 'ok';
      scanRev++;
      return schedule();
    }
    for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue ?? DEFAULTS[k];
    if (
      changes.interests ||
      changes.avoid ||
      changes.strictness ||
      changes.webllmModel ||
      changes.engine ||
      changes.apiProvider ||
      changes.apiModel
    ) {
      settingsRev++;
      verdicts.clear();
      revealed.clear();
      failures.clear();
      stats.analyzed = stats.hidden = 0;
    }
    model = 'ok';
    scanRev++;
    schedule();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'cf-stats') return;
    sendResponse({ ...stats, model, onHome: onHome(), enabled: settings.enabled });
  });

  function die() {
    dead = true;
    observer.disconnect();
    clearInterval(timer);
    root.classList.remove('cf-on', 'cf-remove');
    pill?.remove();
  }

  const observer = new MutationObserver(schedule);
  // X is an SPA: the interval catches route changes (entering/leaving /home).
  const timer = setInterval(schedule, 1000);

  chrome.storage.sync.get(DEFAULTS).then((s) => {
    settings = { ...DEFAULTS, ...s };
    observer.observe(document.body, { childList: true, subtree: true });
    schedule();
  });
})();
