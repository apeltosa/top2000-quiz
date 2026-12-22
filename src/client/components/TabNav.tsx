import type { KeyboardEvent } from "react";

export type AppTab = "quiz" | "leaderboard";

export interface TabNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  ariaHidden?: boolean;
}

const TABS: Array<{ id: AppTab; label: string; panelId: string; tabId: string }> = [
  {
    id: "quiz",
    label: "Current Question",
    panelId: "panel-quiz",
    tabId: "tab-quiz",
  },
  {
    id: "leaderboard",
    label: "Leaderboard",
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
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M9.7 9a2.4 2.4 0 1 1 3.7 2c-.9.6-1.4 1-1.4 2" />
      <circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="none" />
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
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 20v-6h4v6" />
      <path d="M10 20V6h4v14" />
      <path d="M14 20v-9h4v9" />
      <path d="M4 20h16" />
    </svg>
  );
}

export function TabNav({ activeTab, onChange, ariaHidden }: TabNavProps) {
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
      aria-label="Quiz navigation"
      aria-hidden={ariaHidden || undefined}
    >
      <div className="tab-nav-inner" role="tablist" aria-orientation="horizontal">
        {TABS.map((tab, index) => {
          const isActive = activeTab === tab.id;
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
              <span className="tab-label">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
