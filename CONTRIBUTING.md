# Contributing to CalmFeed

Thanks for wanting to help. CalmFeed is a side project, built in public: issues and pull requests are welcome, with no promise on response times.

Found a security problem? Don't open an issue: see [SECURITY.md](SECURITY.md) and report it privately.

## Before you start

- **Bugs:** open an issue with your browser, the engine you use (Gemini Nano, WebGPU or API key + provider) and what you saw on `x.com/home`. A screenshot of the extension's errors page (`chrome://extensions` → CalmFeed → Errors) helps a lot.
- **Features:** open an issue first so we can agree on the idea before you write code. CalmFeed tries to stay small: filter the home timeline, nothing more.

## Setup

```bash
npm install     # also turns on the git hooks
npm run build   # downloads the models' .wasm into models/ and builds src/offscreen.bundle.js
```

Load it in a Chromium browser: `chrome://extensions` → **Developer mode** → **Load unpacked** → pick this folder. After changing `src/offscreen.js` or `src/lib/*`, run `npm run build` again and reload the extension.

### Secrets check

A pre-commit hook in `.githooks/` runs [gitleaks](https://github.com/gitleaks/gitleaks) on staged changes and blocks commits that contain secrets. It needs gitleaks installed (macOS: `brew install gitleaks`). Never commit a real API key, even in a test.

## Where things are

- **X's front-end changes often.** If tweets stop being filtered, the selectors in `src/content.js` (`findPosts`, `tweetData`) are the first place to look, and a PR there helps everyone.
- **What the model is asked** lives in `src/lib/classifier.js`. The model only answers closed questions; the keep/hide decision is in `decide()`, in code.
- **API providers** are in `src/lib/provider-meta.js` and `src/lib/providers.js`.

## Rules that keep users safe

- Tweets and API keys go **only** to the provider the user chose, and nowhere in local mode. No analytics, telemetry or new servers.
- API keys stay in `chrome.storage.local` or `chrome.storage.session`, never in `chrome.storage.sync`.
- No remote code: everything that runs ships in the package.
- When something fails, the tweet stays visible.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep the change focused on one thing, and run `npm run build`.
3. Test it on `x.com/home` with at least one engine.
4. Open the PR and fill in the template.

Every PR needs an approval from the maintainer and is squash-merged into `main`, so the PR title becomes the commit message: write it in English, in the imperative ("Fix selectors for quoted tweets").

By contributing, you agree that your work is released under the project's [MIT license](LICENSE).
