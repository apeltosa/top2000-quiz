import type { KeyboardEvent } from "react";
import { useI18n } from "../i18n/context.tsx";

export type AppTab = "quiz" | "leaderboard";

export interface TabNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  ariaHidden?: boolean;
}

const TABS: Array<{ id: AppTab; panelId: string; tabId: string }> = [
  {
    id: "quiz",
    panelId: "panel-quiz",
    tabId: "tab-quiz",
  },
  {
    id: "leaderboard",
    panelId: "panel-leaderboard",
    tabId: "tab-leaderboard",
  },
];

function QuizIcon() {
  return (
    <svg
      className="tab-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.2" />
      <circle cx="12" cy="12" r="6.8" strokeWidth="0.9" opacity="0.55" />
      <path d="M9.8 9.2a2.3 2.3 0 1 1 3.5 1.9c-.85.55-1.3.95-1.3 1.9" />
      <circle cx="12" cy="16.4" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  );
}

function LeaderboardIcon() {
  return (
    <svg
      className="tab-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 19v-5h4v5" />
      <path d="M10 19V7h4v12" />
      <path d="M15 19v-8h4v8" />
      <path d="M3 19h18" />
      <path d="M12 3.2l.9 1.6 1.6.9-1.6.9-.9 1.6-.9-1.6-1.6-.9 1.6-.9z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TabNav({ activeTab, onChange, ariaHidden }: TabNavProps) {
  const { t } = useI18n();

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = TABS[nextIndex]!;
      onChange(targetTab.id);
      document.getElementById(targetTab.tabId)?.focus();
    }
  }

  return (
    <nav
      className="tab-nav"
      aria-label={t.tabs.navLabel}
      aria-hidden={ariaHidden || undefined}
    >
      <div className="tab-nav-inner" role="tablist" aria-orientation="horizontal">
        {TABS.map((tab, index) => {
          const isActive = activeTab === tab.id;
          const label = tab.id === "quiz" ? t.tabs.quiz : t.tabs.leaderboard;
          return (
            <button
              key={tab.id}
              id={tab.tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={tab.panelId}
              tabIndex={isActive ? 0 : -1}
              className={`tab-button${isActive ? " tab-button-active" : ""}`}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {tab.id === "quiz" ? <QuizIcon /> : <LeaderboardIcon />}
              <span className="tab-label">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
