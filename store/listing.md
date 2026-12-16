# Chrome Web Store listing

Copy-paste material for the Developer Dashboard. Package: `npm run package` → `dist/calmfeed-<version>.zip`.

## Store listing tab

**Name** (from manifest): CalmFeed

**Summary** (from manifest, 114/132 chars):
> Filter your X timeline down to your interests with AI: on-device (Gemini Nano or WebGPU) or with your own API key.

**Category:** Productivity → Workflow & Planning

**Language:** English

**Description:**

```
CalmFeed turns your X home timeline into a feed about what you actually follow X for.

Tell it the topics you want to see (say, Laravel, applied AI, indie hacking) and the ones you never want to see (politics, sports, outrage). As you scroll, an AI model reads each tweet and hides the ones that don't fit. Hidden tweets collapse into a thin strip with the topic and a "show" button, so nothing is ever lost.

PRIVATE BY DEFAULT
The AI runs on your computer. In Google Chrome it uses Gemini Nano, the model built into the browser. In other Chromium browsers (Dia, Arc, Brave…) it runs a Qwen 2.5 model on your GPU via WebGPU, after a one-time download of about 1 GB. No tweet leaves your machine.

OR BRING YOUR OWN KEY
Prefer more accuracy and no download? Paste an API key from Anthropic, Google Gemini, OpenAI or OpenRouter. Tweets go straight from your browser to the provider you picked, in batches of up to 10, which costs cents per month. Your key stays in your browser, is never synced, and can live in memory only if you want.

FEATURES
• "Show me" and "Never show" topic lists
• Three strictness levels: Light, Balanced, Strict
• Collapse hidden tweets or remove them entirely
• Hide promoted posts
• Floating counter on the timeline, one click to turn it off
• "Try it" box to see how any tweet would be classified
• Fails open: if anything goes wrong, tweets stay visible

CalmFeed only acts on your home timeline (x.com/home). Profiles, searches and opened tweets stay untouched. No servers, no analytics, no tracking.

Open source (MIT): https://github.com/ojessecruz/calmfeed

CalmFeed is an independent project and is not affiliated with or endorsed by X Corp.
```

**Graphic assets** (in `store/images/`):
- Icon: `icons/128.png`
- Screenshots (1280×800): `screenshot-1-timeline.png`, `screenshot-2-filter.png`, `screenshot-3-engine.png`
- Small promo tile (440×280): `promo-small-440x280.png`

**Official URL / Homepage:** https://github.com/ojessecruz/calmfeed
**Support URL:** https://github.com/ojessecruz/calmfeed/issues

## Privacy tab

**Single purpose:**
```
CalmFeed filters the user's X (x.com) home timeline, hiding tweets that don't match the topics the user chose, using an AI model that runs in the browser or the user's own AI provider API key.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's settings (topics, strictness, display options, chosen engine) and, if the user adds one, their own AI provider API key, locally in the browser. |
| `offscreen` | The AI model (Gemini Nano or WebLLM/WebGPU) cannot run in the service worker, so CalmFeed runs it in an offscreen document to classify tweets. |
| `unlimitedStorage` | The on-device AI model is a one-time download of about 1 to 2 GB, stored in the browser cache so it doesn't have to be downloaded again. |
| Host permission `https://x.com/*` | The content script reads the text of tweets on the x.com home timeline and hides the ones that don't match the user's topics. It does nothing on other sites. |
| Optional hosts (`api.anthropic.com`, `generativelanguage.googleapis.com`, `api.openai.com`, `openrouter.ai`) | Requested only when the user saves an API key for that provider, in the optional "Your API key" mode, to send tweets to that provider for classification. |

**Remote code:** No, I am not using remote code.
```
All JavaScript and WebAssembly is included in the package (the WebLLM runtime is bundled and the model libraries ship in models/*.wasm). Only model weights (data, not code) are downloaded from Hugging Face.
```

**Data usage** (what the extension collects/handles):
- ☑ **Website content**: tweet text on the x.com home timeline, processed to decide what to hide. On-device by default; sent to the user's chosen AI provider only in the optional API-key mode.
- ☑ **Authentication information**: the user's own AI provider API key, stored locally in the browser and sent only to that provider.
- Everything else: unchecked (no personally identifiable info, health, financial, communications, location, web history or user activity).

Certifications (all three apply):
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/ojessecruz/calmfeed/blob/main/PRIVACY.md

## Distribution tab

- Visibility: Public
- Regions: All regions
- Pricing: Free
