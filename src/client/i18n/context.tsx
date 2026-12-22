import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { DEFAULT_LANGUAGE, type Language } from "../../shared/types.ts";
import { TRANSLATIONS, type Translations } from "./translations.ts";

export const LANGUAGE_STORAGE_KEY = "top2000_language";

function parseLanguageTag(raw: string | null | undefined): Language | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "en" || normalized === "nl") {
    return normalized;
  }
  return null;
}

function saveLanguage(lang: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function detectInitialLanguage(): Language {
  try {
    const queryLang = parseLanguageTag(
      new URLSearchParams(window.location.search).get("lang"),
    );
    if (queryLang) {
      saveLanguage(queryLang);
      return queryLang;
    }
  } catch {
    // Ignore URL parsing errors
  }

  try {
    const stored = parseLanguageTag(
      window.localStorage.getItem(LANGUAGE_STORAGE_KEY),
    );
    if (stored) {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    const candidates =
      navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : [];
    for (const candidate of candidates) {
      if (candidate.toLowerCase().startsWith("nl")) {
        return "nl";
      }
      if (candidate.toLowerCase().startsWith("en")) {
        return "en";
      }
    }
  } catch {
    // Ignore navigator errors
  }

  return DEFAULT_LANGUAGE;
}

export interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  locale: string;
  t: Translations;
}

const I18nContext = createContext<I18nContextValue>({
  lang: DEFAULT_LANGUAGE,
  setLang: () => {},
  locale: "en-GB",
  t: TRANSLATIONS.en,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(detectInitialLanguage);

  const setLang = useCallback((next: Language) => {
    saveLanguage(next);
    setLangState(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      locale: lang === "nl" ? "nl-NL" : "en-GB",
      t: TRANSLATIONS[lang],
    }),
    [lang, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
