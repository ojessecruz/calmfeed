# CalmFeed

A browser extension that filters your X timeline down to your interests with AI. By default the AI runs **on your computer** and nothing leaves the machine.

Two on-device engines, picked automatically:

| Browser | Engine | Download |
|---|---|---|
| Google Chrome 138+ | **Gemini Nano** (Prompt API, built in) | handled by Chrome |
| Dia, Arc, Brave, Chromium… | **Qwen 2.5** via WebGPU ([WebLLM](https://github.com/mlc-ai/web-llm)): Fast (1.5B) or Accurate (3B, non-commercial license, see below), chosen in the settings | ~1 GB or ~2 GB, once |

Or **your own API key** (BYOK), chosen in the settings: Anthropic (`claude-haiku-5-5`), Gemini (`gemini-3.5-flash-lite`), OpenAI (`gpt-6-luna`) or OpenRouter (any model with structured outputs). Tweets go in batches of up to 10 per call. In this mode tweets leave the machine, but only to the provider you picked.

- The key is stored in `chrome.storage.local` (never synced), or only in memory (`chrome.storage.session`) if "Remember the key" is off.
- Both storage areas are restricted to the extension's own pages (`setAccessLevel`), so the script running on x.com can't read the key.
- Permission to reach the API domain is only requested when you save a key (`optional_host_permissions`).

Dia/Arc/Brave expose the Gemini Nano API but don't ship the runtime: the model process crashes on load. So CalmFeed only tries Nano when the browser identifies as "Google Chrome", and if it still fails, switches to WebLLM for that browser version.

## Install (developer mode)

```bash
npm install
npm run build   # downloads the models' .wasm into models/ and builds src/offscreen.bundle.js
```

1. `chrome://extensions` → turn on **Developer mode**
2. **Load unpacked** → pick this folder
3. Open the extension settings → **Download model** (first time only), or paste an API key
4. Write your interests and open `x.com/home`

After changing `src/offscreen.js` or `src/lib/*`, run `npm run build` again and reload the extension.

## Publishing to the Chrome Web Store

```bash
npm run package   # builds and zips only what the extension needs into dist/calmfeed-<version>.zip
```

Listing texts, permission justifications and privacy answers are in [`store/listing.md`](store/listing.md); screenshots and the promo tile are in `store/images/` (their HTML sources are in `store/src/`). Privacy policy: [`PRIVACY.md`](PRIVACY.md).

## How it works

```
content.js (x.com/home)  →  background.js (service worker)  →  offscreen.bundle.js
reads tweets, hides them,    ensures the offscreen document,     picks the engine, queue/batches
shows the pill               relays messages, reads API keys     and cache; answers { topic, relevant }
```

- Local AI doesn't run in workers, so it lives in an offscreen document.
- The model only answers concrete questions (topic, avoid-list match, interest match, professional value) under a JSON Schema; the keep/hide decision is made in code, so strictness changes don't need reclassifying.
- The models' `.wasm` ships inside the extension (the Chrome Web Store doesn't allow remote code); only the weights come from Hugging Face and stay in the browser cache.
- WebLLM frees video memory after 15 idle minutes.
- On any error the tweet **shows**: the filter never hides because of a failure.
- It only acts on `/home`. Profiles, searches and opened tweets are left alone.

## Files

| | |
|---|---|
| `src/content.js` / `content.css` | reads X's DOM, cell states (pending, hidden, revealed), floating pill |
| `src/background.js` | service worker: creates the offscreen document, relays messages, API key and permission checks |
| `src/offscreen.js` | engine choice, Gemini Nano, WebLLM, API batching, queue and cache (becomes `offscreen.bundle.js`) |
| `src/lib/classifier.js` | prompt, schema, response parsing and the keep/hide decision (shared by all engines) |
| `src/lib/webllm-model.js` | WebLLM models (fast and accurate) |
| `src/lib/provider-meta.js` / `providers.js` | BYOK providers and calls (Anthropic SDK; the others via OpenAI-compatible chat completions) |
| `src/lib/settings.js` | defaults, migration of older saved values, API key storage |
| `scripts/build.mjs` | downloads the `.wasm` files and bundles the offscreen document |
| `scripts/package.mjs` | builds and zips the extension for the Chrome Web Store |
| `src/options.*` | interests, strictness, engine, API key, model download and tweet test |
| `src/popup.*` | on/off switch and tab counters |

## Contributing

CalmFeed is a side project, built in public. Issues and pull requests are welcome, with no promise on response times.

A pre-commit hook in `.githooks/` runs [gitleaks](https://github.com/gitleaks/gitleaks) on staged changes and blocks commits that contain secrets. `npm install` turns it on (`git config core.hooksPath .githooks`); it needs gitleaks installed (macOS: `brew install gitleaks`).

X changes its front-end often. If tweets stop being filtered, the selectors in `src/content.js` (`findPosts`, `tweetData`) are the first place to look, and a PR there helps everyone.

Pull requests go to `main` through review: every change needs an approval from the maintainer and is squash-merged. Found a security problem? See [SECURITY.md](SECURITY.md) and report it privately.

## License

The code is released under the [MIT License](LICENSE).

**Name and logo.** The MIT License covers the code, not the brand. "CalmFeed" and its icon identify the official extension: forks are welcome, but please publish them under a different name and icon so nobody mistakes them for the original.

## Third-party components

| Component | License | How it's used |
|---|---|---|
| [WebLLM](https://github.com/mlc-ai/web-llm) (`@mlc-ai/web-llm`) | Apache-2.0 | bundled into `offscreen.bundle.js` |
| WebLLM model libraries (`models/*.wasm`, from [binary-mlc-llm-libs](https://github.com/mlc-ai/binary-mlc-llm-libs)) | Apache-2.0 | downloaded by `npm run build`, shipped inside the extension |
| [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (`@anthropic-ai/sdk`) | MIT | bundled into `offscreen.bundle.js` |
| [Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) weights ("Fast") | Apache-2.0 | downloaded by the user's browser from Hugging Face, never shipped |
| [Qwen2.5-3B-Instruct](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct) weights ("Accurate") | [Qwen Research License](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE), **non-commercial only** | downloaded by the user's browser from Hugging Face, never shipped |

The Accurate model's license only allows research and evaluation use. If CalmFeed (or a fork) is ever offered commercially, that model needs a license from Alibaba Cloud or has to be swapped for one with a permissive license.
