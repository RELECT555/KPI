import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// Static imports, not the http backend: the locale JSON is small, and bundling
// it removes a network round-trip on first paint (no flash of untranslated
// chrome). A new namespace = imports here + `resources` below (+ check-locales).
import enCommon from './locales/en/common.json';
import enErrors from './locales/en/errors.json';
import ruCommon from './locales/ru/common.json';
import ruErrors from './locales/ru/errors.json';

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
    resources: {
      ru: { common: ruCommon, errors: ruErrors },
      en: { common: enCommon, errors: enErrors },
    },
    supportedLngs: ['ru', 'en'],
    fallbackLng: 'ru',
    defaultNS: 'common',
    // React already escapes; double-escaping mangles interpolated values.
    interpolation: { escapeValue: false },
  });

export default i18n;
