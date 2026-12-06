import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// Every locales/<lng>/<ns>.json is a namespace, picked up at BUILD time and
// bundled (no http backend: no network round-trip, no flash of untranslated
// chrome). A new namespace is just a new JSON file in BOTH locales, which
// `npm run check-locales` enforces: nothing to register here.
type Json = Record<string, unknown>;
const context = import.meta.webpackContext('./locales', { recursive: true, regExp: /\.json$/, mode: 'sync' });
const resources: Record<string, Record<string, Json>> = {};
for (const key of context.keys()) {
  const match = /^\.\/([^/]+)\/([^/]+)\.json$/.exec(key);
  if (!match) continue;
  const [, lng = '', ns = ''] = match;
  const mod = context(key) as Json & { default?: Json };
  (resources[lng] ??= {})[ns] = mod.default ?? mod;
}

// Base locale is ru, second is en (docs/frontend/01-overview.md §10). Only the
// interface is translated, never data (FE-INV-7). The document language follows
// the interface language; registered BEFORE init: the first detection fires too.
i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng.split('-')[0] ?? 'ru';
});

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    supportedLngs: ['ru', 'en'],
    fallbackLng: 'ru',
    defaultNS: 'common',
    // React already escapes; double-escaping mangles interpolated values.
    interpolation: { escapeValue: false },
  });

export default i18n;
