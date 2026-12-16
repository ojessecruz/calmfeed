# Security Policy

CalmFeed handles people's AI provider API keys and reads their X timeline, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Report it privately through GitHub instead:

1. Go to the [Security tab](https://github.com/ojessecruz/calmfeed/security) of this repository.
2. Click **Report a vulnerability**.

Include what you found, how to reproduce it and what an attacker could do with it. You'll get a reply within a few days. Once a fix ships, you'll be credited in the release notes unless you'd rather not be.

## Supported versions

Only the latest version published on the Chrome Web Store gets security fixes.

## Scope

Especially welcome:

- Ways for a web page, x.com included, to read a stored API key
- API keys or tweets being sent anywhere other than the provider the user chose
- Code from outside the package being executed by the extension

Out of scope: issues in X itself, in the AI providers' APIs, or that need someone with access to the user's unlocked computer.
