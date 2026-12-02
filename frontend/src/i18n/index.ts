import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import zhTW from './locales/zh-TW.json';
import ja from './locales/ja.json';

export const SUPPORTED_LANGUAGES = ['en', 'zh-TW', 'ja'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const LANG_STORAGE_KEY = 'nexusflow_lang';

const normalizeLanguage = (raw?: string | null): SupportedLanguage => {
  if (!raw) return 'en';
  const lower = raw.toLowerCase();
  if (lower.startsWith('zh')) return 'zh-TW';
  if (lower.startsWith('ja')) return 'ja';
  return 'en';
};

const detectInitialLanguage = (): SupportedLanguage => {
  const saved = localStorage.getItem(LANG_STORAGE_KEY);
  if (saved && (SUPPORTED_LANGUAGES as readonly string[]).includes(saved)) {
    return saved as SupportedLanguage;
  }
  return normalizeLanguage(navigator.language);
};

const syncHtmlLang = (lng: string) => {
  document.documentElement.lang = lng;
};

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    'zh-TW': { translation: zhTW },
    ja: { translation: ja },
  },
  lng: detectInitialLanguage(),
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

syncHtmlLang(i18n.language);

i18n.on('languageChanged', (lng) => {
  localStorage.setItem(LANG_STORAGE_KEY, lng);
  syncHtmlLang(lng);
});

export default i18n;
