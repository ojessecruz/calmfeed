// Shared by every engine (Gemini Nano, WebLLM and the API providers):
// prompt, response schema and result parsing.

// Prompt API (Gemini Nano) officially supports en, es, ja, de, fr. Instructions are in
// English; the model still reads tweets in other languages (Portuguese included) fine.
export const LANG = {
  expectedInputs: [{ type: 'text', languages: ['en', 'es'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

// The model doesn't decide whether a tweet stays: it only answers concrete questions
// (topic, which avoid-list item, which interest, whether it has professional value),
// with the lists as closed options (enum). The final call is made in code (decide),
// so strictness can change without reclassifying, and small models do better this way.

export const NONE = 'none';

export function splitList(text) {
  const seen = new Set();
  return text
    .split(/[,;\n|]/)
    .map((s) => s.trim().slice(0, 40))
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
    .slice(0, 30);
}

export function buildSchema(s) {
  return {
    type: 'object',
    properties: {
      topic: { type: 'string' },
      avoid_match: { type: 'string', enum: [NONE, ...splitList(s.avoid)] },
      professional: { type: 'boolean' },
      interest_match: { type: 'string', enum: [NONE, ...splitList(s.interests)] },
    },
    required: ['topic', 'avoid_match', 'professional', 'interest_match'],
    additionalProperties: false,
  };
}

// Topics are shown on the timeline ("Hidden by CalmFeed · politics"), so they follow the
// browser's language. Gemini Nano only outputs the languages in LANG: it stays in English.
export const topicLanguage = (s) => (/^pt/i.test(s.uiLanguage ?? '') ? 'Brazilian Portuguese' : 'English');

export function systemPrompt(s) {
  const avoid = splitList(s.avoid);
  const interests = splitList(s.interests);
  return [
    'You classify tweets from a Twitter/X timeline. Tweets can be in any language.',
    'Reply only with JSON, with these fields in this order:',
    `- "topic": the real-world subject of the tweet, 1 to 3 words in ${topicLanguage(s)}, lowercase.`,
    '  Think about who and what is mentioned: names of clubs, athletes and coaches mean a sport;',
    '  names of politicians, parties or government mean politics; names of tools or languages mean technology.',
    `- "avoid_match": the item of the AVOID list that matches the topic, or "${NONE}".`,
    '- "professional": true only if the tweet has technical, business, product or learning value;',
    '  false for sports, entertainment, celebrities, jokes, memes, outrage, politics or personal life.',
    `- "interest_match": the item of the INTERESTS list that the tweet is explicitly about, or "${NONE}".`,
    `  If the tweet does not mention that technology or subject, answer "${NONE}".`,
    '',
    `AVOID: ${avoid.length ? avoid.join(' | ') : `(empty: always "${NONE}")`}`,
    `INTERESTS: ${interests.length ? interests.join(' | ') : `(empty: always "${NONE}")`}`,
  ].join('\n');
}

// Key of whatever changes the classification. Strictness is left out: it only changes the decision.
export function settingsKey(s) {
  return JSON.stringify([splitList(s.interests), splitList(s.avoid), topicLanguage(s)]);
}

const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

export function tweetPrompt(t) {
  const lines = [];
  if (t.author) lines.push(`Author: ${clip(t.author, 80)}`);
  if (t.context) lines.push(`Context: ${clip(t.context, 80)}`);
  lines.push(`Tweet: ${t.text ? clip(t.text, 1200) : '(no text, only image or video)'}`);
  if (t.quote) lines.push(`Quoted tweet: ${clip(t.quote, 600)}`);
  if (t.media) lines.push(`Image description: ${clip(t.media, 300)}`);
  return lines.join('\n');
}

export function parseResult(raw) {
  return parseFields(JSON.parse(raw));
}

export function parseFields(r) {
  return {
    topic: String(r.topic ?? '').trim().toLowerCase().slice(0, 32),
    avoid: r.avoid_match && r.avoid_match !== NONE ? String(r.avoid_match) : null,
    interest: r.interest_match && r.interest_match !== NONE ? String(r.interest_match) : null,
    professional: r.professional === true,
  };
}

// ---------- several tweets per call (APIs) ----------

export function buildBatchSchema(s) {
  const item = buildSchema(s);
  return {
    type: 'object',
    properties: {
      results: {
        type: 'array',
        items: {
          ...item,
          properties: { i: { type: 'integer' }, ...item.properties },
          required: ['i', ...item.required],
        },
      },
    },
    required: ['results'],
    additionalProperties: false,
  };
}

export function batchPrompt(tweets) {
  return [
    `Classify each of the ${tweets.length} tweets below.`,
    'Reply with "results": one entry per tweet, in the same order, with "i" equal to the tweet number.',
    '',
    ...tweets.map((t, n) => `[${n + 1}]\n${tweetPrompt(t)}\n`),
  ].join('\n');
}

// The avoid list always wins. Then:
//   light    → keeps everything else
//   balanced → keeps what matches an interest or has professional value
//   strict   → keeps only what matches an interest
//
// Consistency checks (small models contradict themselves):
//   - if the topic is an avoid-list item, it counts as avoided even if avoid_match says "none"
//   - an interest only counts if the tweet has professional value or the topic is the interest itself
const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const overlaps = (a, b) => !!a && !!b && (norm(a).includes(norm(b)) || norm(b).includes(norm(a)));

export function decide(c, strictness, settings) {
  const avoid = c.avoid ?? splitList(settings?.avoid ?? '').find((item) => overlaps(c.topic, item)) ?? null;
  if (avoid) return { relevant: false, topic: avoid.toLowerCase() };

  const interest = c.interest && (c.professional || overlaps(c.topic, c.interest));
  const relevant = strictness === 'light' ? true : strictness === 'strict' ? !!interest : !!interest || c.professional;
  return { relevant, topic: c.topic };
}

// ---------- Gemini Nano ----------

// Only the official Google Chrome ships the Gemini Nano runtime. Dia, Arc, Brave etc.
// expose the API, but the model process crashes on load.
export function isGoogleChrome() {
  return navigator.userAgentData?.brands?.some((b) => b.brand === 'Google Chrome') ?? false;
}

export async function nanoAvailability() {
  if (!('LanguageModel' in self)) return 'unsupported';
  try {
    return await LanguageModel.availability(LANG);
  } catch {
    return 'unavailable';
  }
}

async function sampling() {
  // In extensions, temperature and topK go together or not at all. topK 1 = always the most likely answer.
  try {
    const p = await LanguageModel.params();
    return { temperature: p.defaultTemperature, topK: 1 };
  } catch {
    return {};
  }
}

// Some devices report "available" but reject the session with certain options.
// Try from the fullest config to the simplest and remember the one that worked.
const ATTEMPTS = [
  ['full', async () => ({ ...LANG, ...(await sampling()) })],
  ['no sampling', async () => ({ ...LANG })],
  ['minimal', async () => ({})],
];
let working = 0;

export async function nanoCreateBase(settings) {
  const errors = [];
  for (let i = working; i < ATTEMPTS.length; i++) {
    const [label, options] = ATTEMPTS[i];
    try {
      const session = await LanguageModel.create({
        ...(await options()),
        initialPrompts: [{ role: 'system', content: systemPrompt({ ...settings, uiLanguage: 'en' }) }],
      });
      working = i;
      return session;
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      console.warn(`[CalmFeed] Gemini Nano create() failed (${label}):`, e?.name, e?.message);
      errors.push(`${label}: ${e?.name} ${e?.message}`);
    }
  }
  throw new Error(errors.join('\n'));
}

// Each tweet runs on a clone of the base session: reuses the system prompt
// without carrying history from one tweet to the next.
export async function nanoClassify(base, tweet, schema) {
  const session = await base.clone();
  try {
    return parseResult(await session.prompt(tweetPrompt(tweet), { responseConstraint: schema }));
  } finally {
    session.destroy();
  }
}
