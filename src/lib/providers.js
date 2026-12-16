// API calls for the "Your API key" mode. Runs in the offscreen document (bundled).
import Anthropic from '@anthropic-ai/sdk';
import { provider } from './provider-meta.js';

export class ApiError extends Error {
  constructor(code, detail) {
    super(detail ?? code);
    this.code = code;
  }
}

const MAX_TOKENS = 2048; // ~10 tweets × ~60 JSON tokens each, with headroom

// ---------- Anthropic (official SDK) ----------

async function callAnthropic({ apiKey, model, system, user, schema }) {
  // The key belongs to the user and stays in their browser: that's the BYOK use case.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  let res;
  try {
    res = await client.messages.create({
      model,
      max_tokens: MAX_TOKENS,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      throw new ApiError('model-bad-key', 'Anthropic rejected the key.');
    }
    if (e instanceof Anthropic.RateLimitError) throw new ApiError('api-rate-limit', 'API rate limit reached.');
    if (e instanceof Anthropic.APIError) throw new ApiError('api-error', `Anthropic ${e.status ?? ''}: ${e.message}`);
    throw new ApiError('api-error', e?.message ?? String(e));
  }
  if (res.stop_reason === 'refusal') throw new ApiError('api-refusal', res.stop_details?.explanation ?? 'The model refused.');
  if (res.stop_reason === 'max_tokens') throw new ApiError('api-error', 'Response cut off (max_tokens).');
  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return JSON.parse(text);
}

// ---------- OpenAI, Gemini and OpenRouter (OpenAI-compatible chat completions) ----------

async function callOpenAICompatible({ p, apiKey, model, system, user, schema }) {
  const post = (extra) =>
    fetch(`${p.baseURL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: MAX_TOKENS,
        response_format: { type: 'json_schema', json_schema: { name: 'tweets', strict: true, schema } },
        ...extra,
      }),
    });

  let res = await post(p.extra ?? {});
  // An optional parameter the chosen model doesn't accept: retry without it.
  if (res.status === 400 && p.extra) res = await post({});

  if (res.status === 401 || res.status === 403) throw new ApiError('model-bad-key', `${p.label} rejected the key.`);
  if (res.status === 429) throw new ApiError('api-rate-limit', `${p.label} API rate limit reached.`);
  if (!res.ok) throw new ApiError('api-error', `${p.label} ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const data = await res.json();
  const message = data.choices?.[0]?.message;
  if (message?.refusal) throw new ApiError('api-refusal', message.refusal);
  if (!message?.content) throw new ApiError('api-error', `${p.label} responded with no content.`);
  return JSON.parse(message.content);
}

export function callProvider({ providerId, ...args }) {
  if (!args.apiKey) throw new ApiError('model-needs-key', 'API key missing.');
  if (providerId === 'anthropic') return callAnthropic(args);
  return callOpenAICompatible({ p: provider(providerId), ...args });
}
