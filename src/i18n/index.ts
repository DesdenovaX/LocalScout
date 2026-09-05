import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { I18nManager } from "react-native";
import { storage } from "../services/storage";
import en from "./translations/en.json";
import ar from "./translations/ar.json";

export type AppLanguage = "en" | "ar";

const LANGUAGE_KEY = "language_preference";
const detectLanguage = (): AppLanguage => {
  const saved = storage.getString(LANGUAGE_KEY) as AppLanguage | undefined;
  if (saved) {
    return saved;
  }
  return "ar";
};

export const currentLanguage = detectLanguage();

export const setAppLanguage = async (language: AppLanguage) => {
  storage.set(LANGUAGE_KEY, language);
  I18nManager.allowRTL(false);
  I18nManager.forceRTL(false);
  // i18next's default export is the configured singleton instance.
  // eslint-disable-next-line import/no-named-as-default-member
  await i18n.changeLanguage(language);
};

I18nManager.allowRTL(false);
I18nManager.forceRTL(false);

// i18next's default export is the configured singleton instance.
// eslint-disable-next-line import/no-named-as-default-member
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: currentLanguage,
  fallbackLng: "ar",
  interpolation: { escapeValue: false },
  compatibilityJSON: "v4",
});

export default i18n;
