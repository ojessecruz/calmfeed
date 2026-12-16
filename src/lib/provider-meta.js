// Providers for the "Your API key" mode (BYOK).
// Data only: used by the options page, the service worker and the offscreen document.
// OpenAI, Gemini and OpenRouter share one format (OpenAI-compatible chat completions);
// Anthropic goes through its official SDK.
export const PROVIDERS = {
  anthropic: {
    label: 'Anthropic',
    defaultModel: 'claude-haiku-5-5',
    models: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
    origin: 'https://api.anthropic.com/*',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyPrefix: 'sk-ant-',
    safety: 'create a key just for CalmFeed, in a workspace with a monthly spend limit in the Console.',
  },
  gemini: {
    label: 'Gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    models: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'],
    origin: 'https://generativelanguage.googleapis.com/*',
    keyUrl: 'https://aistudio.google.com/apikey',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    safety: 'use a key from a project without billing enabled: on the free tier it can\'t generate charges.',
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-6-luna',
    models: ['gpt-6-luna', 'gpt-6.1-terra'],
    origin: 'https://api.openai.com/*',
    keyUrl: 'https://platform.openai.com/api-keys',
    baseURL: 'https://api.openai.com/v1',
    extra: { reasoning_effort: 'none' }, // simple classification: no reasoning, faster
    keyPrefix: 'sk-',
    safety: 'create the key in a project just for CalmFeed, with a low monthly budget.',
  },
  openrouter: {
    label: 'OpenRouter',
    defaultModel: 'anthropic/claude-haiku-5.5',
    models: ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna', 'google/gemini-3.5-flash-lite', 'qwen/qwen3.8-flash'],
    origin: 'https://openrouter.ai/*',
    keyUrl: 'https://openrouter.ai/keys',
    baseURL: 'https://openrouter.ai/api/v1',
    // Only route to providers of the model that support structured outputs.
    extra: { provider: { require_parameters: true } },
    keyPrefix: 'sk-or-',
    safety: 'create a key just for CalmFeed with a credit limit (OpenRouter supports per-key limits).',
  },
};

export const provider = (id) => PROVIDERS[id] ?? PROVIDERS.anthropic;
export const apiModelOf = (settings) => settings.apiModel?.trim() || provider(settings.apiProvider).defaultModel;
export const apiLabelOf = (settings) => `${provider(settings.apiProvider).label} · ${apiModelOf(settings)}`;
