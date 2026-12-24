import type { Language } from "../../shared/types.ts";
import { useI18n } from "../i18n/context.tsx";

export interface LanguageSwitcherProps {
  variant?: "header" | "vellum";
}

const LANGUAGE_OPTIONS: ReadonlyArray<{ code: Language; short: string }> = [
  { code: "en", short: "EN" },
  { code: "nl", short: "NL" },
];

export function LanguageSwitcher({
  variant = "header",
}: LanguageSwitcherProps) {
  const { lang, setLang, t } = useI18n();

  return (
    <div
      className={`lang-switcher lang-switcher-${variant}`}
      role="group"
      aria-label={t.common.languageSwitcherLabel}
    >
      {LANGUAGE_OPTIONS.map((option) => {
        const isActive = lang === option.code;
        const fullName =
          option.code === "nl"
            ? t.common.langDutchName
            : t.common.langEnglishName;
        return (
          <button
            key={option.code}
            type="button"
            className={`lang-switcher-btn${isActive ? " lang-switcher-btn-active" : ""}`}
            onClick={() => setLang(option.code)}
            aria-pressed={isActive}
            aria-label={fullName}
            title={fullName}
          >
            {option.short}
          </button>
        );
      })}
    </div>
  );
}
