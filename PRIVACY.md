# CalmFeed Privacy Policy

_Last updated: December 16, 2026_

CalmFeed is a browser extension that hides tweets on your X home timeline that don't match the topics you choose. This policy explains what the extension reads, where that data goes, and what it stores.

**Short version:** CalmFeed has no server and collects nothing. By default, everything happens on your computer. If you choose to use your own API key, tweets are sent only to the AI provider you picked, using your key.

## What CalmFeed reads

On `x.com/home` only, CalmFeed reads the text of the tweets shown in your timeline: author name and handle, tweet text, quoted tweet text, image descriptions (alt text) and "reposted by" context. It needs this to decide whether each tweet matches your topics.

It does not read your direct messages, notifications, profile pages, searches, opened tweets, passwords or cookies, and it does not act on any other website.

## Where that data goes

It depends on the engine you choose in the settings:

- **On this computer (default).** Tweets are classified by an AI model running inside your browser: Gemini Nano (built into Google Chrome) or a Qwen 2.5 model running on your GPU via WebGPU. **No tweet leaves your computer.** The Qwen model weights are downloaded once from Hugging Face and stored in your browser; that download sends no tweet or personal data.
- **Your API key (optional).** If you choose this mode, the tweets on your timeline are sent, in batches, directly from your browser to the AI provider you selected (Anthropic, Google Gemini, OpenAI or OpenRouter), authenticated with your own key. They are used only to get the topic classification back. Nothing goes through any server run by CalmFeed. What the provider does with that data is governed by its own privacy policy and your agreement with it:
  - Anthropic: https://www.anthropic.com/legal/privacy
  - Google Gemini API: https://aistudio.google.com/docs/terms
  - OpenAI: https://openai.com/policies/privacy-policy
  - OpenRouter: https://openrouter.ai/privacy

CalmFeed never sells, shares or transfers your data to anyone else, never uses it for advertising, and never uses it for anything other than filtering your timeline.

## What CalmFeed stores

- **Your settings** (topics to show, topics to hide, strictness, display options, chosen engine and provider) are saved in `chrome.storage.sync`, so your browser can sync them across your own devices through your browser account.
- **Your API key**, if you add one, is saved only in this browser: in `chrome.storage.local` (on disk, never synced), or only in memory if you turn off "Remember the key", in which case it is erased when the browser closes. Both storage areas are restricted to the extension's own pages; scripts running on x.com cannot read them. You can remove the key at any time with the "Remove" button.
- **Classification results** are kept in memory only, to avoid classifying the same tweet twice, and are discarded when the browser closes.
- **Downloaded model files** are stored in the browser cache.

Uninstalling CalmFeed deletes all of the above from your browser.

## Analytics and tracking

None. CalmFeed has no analytics, no telemetry, no crash reporting and no remote logging.

## Permissions

- **Read and change data on x.com:** to read timeline tweets and hide the ones you don't want to see.
- **Storage / unlimited storage:** to save your settings and keep the downloaded AI model (about 1 to 2 GB) in the browser.
- **Offscreen document:** to run the AI model, which can't run in the extension's background worker.
- **Access to an AI provider's domain** (optional, requested only when you save a key for that provider): to send tweets to that provider in "Your API key" mode.

## Open source

CalmFeed's source code is public, so you can check everything above: https://github.com/ojessecruz/calmfeed

## Changes and contact

If this policy changes, the new version will be published at this address with a new date. Questions: open an issue at https://github.com/ojessecruz/calmfeed/issues
