// Texts come from _locales/<lang>/messages.json; Chrome picks the browser's language
// (pt_BR or en, the default). Works in extension pages and the service worker, not in
// the offscreen document.

// t('pillHidden', 3) -> "3 hidden". Falls back to the key, so a missing text is easy to spot.
export const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;

// Fills the page from attributes: data-i18n (text), data-i18n-placeholder, data-i18n-aria,
// data-i18n-title and data-i18n-chips (the tag input's empty-state placeholder).
export function localize(root = document) {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-chips]')) el.dataset.placeholder = t(el.dataset.i18nChips);
}
