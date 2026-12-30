import type {
  CurrentSource,
  Difficulty,
  Language,
  MatchMethod,
} from "../../shared/types.ts";
import { ApiError } from "../api.ts";

export interface Translations {
  common: {
    localFallback: string;
    ptSingular: string;
    ptPlural: string;
    pointSingular: string;
    pointPlural: string;
    difficulty: Record<Difficulty, string>;
    difficultyShort: Record<Difficulty, string>;
    languageSwitcherLabel: string;
    langEnglishName: string;
    langDutchName: string;
  };
  app: {
    loadingPreview: (rank: number) => string;
    loadingSchedule: string;
    syncQuizError: string;
    verifySessionError: string;
    storageBlockedWarning: string;
    footer: (tz: string) => string;
  };
  header: {
    previewBadge: string;
    enterPreview: string;
    exitPreview: string;
    playingAs: string;
    edit: string;
    editAriaLabel: string;
    displayNameLabel: string;
    saving: string;
    save: string;
    cancel: string;
    updateNameError: string;
    lessBoringBanner: string;
  };
  onboarding: {
    title: string;
    subtitle: string;
    displayNameLabel: string;
    placeholder: string;
    metaHint: string;
    submitting: string;
    submit: string;
    saveNameError: string;
  };
  tabs: {
    navLabel: string;
    quiz: string;
    leaderboard: string;
  };
  preview: {
    sectionLabel: string;
    pill: string;
    note: string;
    exit: string;
    prev: (rank?: number) => string;
    prevAria: (canGoPrev: boolean, rank: number) => string;
    random: string;
    randomAria: string;
    next: (rank?: number) => string;
    nextAria: (canGoNext: boolean, rank: number) => string;
    rankLabel: string;
    go: string;
    presetsAria: string;
    errWholeNumber: string;
    errRange: (min: number, max: number) => string;
    finalDayToggle: string;
    finalDayToggleAria: (active: boolean) => string;
  };
  finalDay: {
    headerRibbon: string;
    bannerAriaLabel: string;
    bannerKicker: string;
    bannerTitle: string;
    countdownLabel: (time: string) => string;
    previewWindowNote: string;
    chipSpeed: string;
    multiplierTag: string;
    leaderboardBadge: string;
  };
  broadcast: {
    preSectionLabel: string;
    preHeading: string;
    preCopy: string;
    startsLabel: (zone: string) => string;
    yourTimeLabel: (zone: string) => string;
    openingSong: string;
    previewCtaCopy: string;
    previewCtaButton: string;
    intermissionSectionLabel: string;
    intermissionHeading: string;
    intermissionCopy: string;
    upNext: string;
    postSectionLabel: string;
    postHeading: string;
    postCopy: string;
    watchWrapupButton: string;
  };
  song: {
    sectionLabel: string;
    rankAria: (rank: number) => string;
    sourceAria: (label: string) => string;
    sourceLabels: Record<CurrentSource, string>;
    netherlandsLabel: (zone: string) => string;
    yourTimeLabel: (zone: string) => string;
    previewProgressAria: string;
    previewProgressText: string;
    triviaQuestion: string;
    speedBonusCountdown: (seconds: number) => string;
    speedBonusCountdownAria: (seconds: number) => string;
    upNextAria: string;
    upNext: string;
  };
  progress: {
    ariaLabel: string;
    elapsed: (time: string) => string;
    left: (time: string) => string;
  };
  answer: {
    matchMethods: Partial<Record<MatchMethod, string>>;
    correctBadge: (points: number, unit: string) => string;
    wrongBadge: string;
    yourAnswerLabel: string;
    officialAnswerLabel: string;
    lockedNote: string;
    needNameError: string;
    emptyError: string;
    submitError: string;
    inputLabel: (points: number, unit: string) => string;
    inputLabelSpeedBonus: (points: number, unit: string) => string;
    inputLabelDoubleDay: (points: number, unit: string) => string;
    inputLabelDoubleDaySpeedBonus: (points: number, unit: string) => string;
    speedBonusPill: string;
    doublePointsPill: string;
    placeholder: string;
    submitting: string;
    submit: string;
    hint: string;
  };
  leaderboard: {
    sectionLabel: string;
    demoKicker: string;
    liveKicker: string;
    demoTitle: string;
    liveTitle: string;
    refreshAria: string;
    refreshing: string;
    refresh: string;
    demoPill: string;
    demoBanner: string;
    metaPrefix: string;
    updatedAt: (time: string) => string;
    loadError: string;
    loading: string;
    emptyHeading: string;
    emptyDemo: string;
    emptyLive: string;
    podiumAria: string;
    listAria: string;
    youBadge: string;
    correctOfTotal: (correct: number, total: number) => string;
    breakdownAria: string;
    breakdownTitle: Record<Difficulty, string>;
  };
  celebration: {
    kicker: string;
    speedBonusPill: string;
    doublePointsPill: string;
    finalDaySpeedBonusPill: string;
    ariaLabel: (
      points: number,
      pointsWord: string,
      difficultyLabel?: string,
      speedBonus?: boolean,
      doublePoints?: boolean,
    ) => string;
    hint: string;
  };
  wrapup: {
    dialogAriaLabel: string;
    progressAriaLabel: string;
    jumpToSlideAria: (index: number, total: number) => string;
    pause: string;
    play: string;
    close: string;
    prev: string;
    next: string;
    holdHint: string;
    previewBadge: string;
    previewSources: {
      live: string;
      demo: string;
      mock: string;
    };
    previewSourceGroupAria: string;
    intro: {
      kicker: string;
      title: string;
      subtitle: string;
      statPlayers: string;
      statAnswers: string;
      statCorrect: string;
      statSpeedBonuses: string;
    };
    podium: {
      kickers: Record<1 | 2 | 3, string>;
      titles: Record<1 | 2 | 3, string>;
      youBadge: string;
      correctOfTotal: (correct: number, total: number) => string;
      nameJourneyHeading: string;
      originalNameBadge: string;
      unchangedNameNote: string;
      currentNameBadge: string;
    };
    awards: {
      unclaimed: string;
      tieLabel: string;
      fastestDraw: {
        kicker: string;
        title: string;
        subtitle: string;
        stat: (count: number) => string;
      };
      sharpShooter: {
        kicker: string;
        title: string;
        subtitle: string;
        stat: (accuracyPct: number) => string;
        accuracy: (correct: number, total: number) => string;
        thresholdNote: (minAnswers: number) => string;
      };
      trueGrit: {
        kicker: string;
        title: string;
        subtitle: string;
        stat: (count: number) => string;
        correctNote: (correct: number) => string;
      };
      stormTrooper: {
        kicker: string;
        title: string;
        subtitle: string;
        stat: (count: number) => string;
        examplesHeading: string;
        songRankTag: (rank: number) => string;
      };
    };
    progression: {
      kicker: string;
      title: string;
      rankLabel: string;
      rankValue: (rank: number, total: number) => string;
      correctLabel: string;
      bestDayLabel: string;
      bestDayNone: string;
      finalDayShort: string;
      emptyNoAnswers: string;
      emptyZeroPoints: string;
      chartAriaLabel: (
        points: number,
        correct: number,
        rank: number,
        totalPlayers: number,
      ) => string;
      chartEmptyAriaLabel: string;
      difficultyStripAria: (
        easyPts: number,
        easySpeed: number,
        mediumPts: number,
        mediumSpeed: number,
        hardPts: number,
        hardSpeed: number,
      ) => string;
      speedBonusStripKey: (formattedPoints: string) => string;
    };
    summary: {
      kicker: string;
      title: string;
      subtitle: string;
      championLabel: string;
      replay: string;
      viewLeaderboard: string;
      close: string;
    };
  };
  errors: {
    ALREADY_SUBMITTED: string;
    SONG_NOT_STARTED: string;
    SUBMISSION_WINDOW_CLOSED: string;
    PLAYER_NOT_FOUND: string;
    SONG_NOT_FOUND: string;
    DISPLAY_NAME_EMPTY: string;
    DISPLAY_NAME_TOO_LONG: (max: number) => string;
    ANSWER_EMPTY: string;
    ANSWER_TOO_LONG: (max: number) => string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    common: {
      localFallback: "Local",
      ptSingular: "pt",
      ptPlural: "pts",
      pointSingular: "point",
      pointPlural: "points",
      difficulty: {
        Easy: "Easy",
        Medium: "Medium",
        Hard: "Hard",
      },
      difficultyShort: {
        Easy: "E",
        Medium: "M",
        Hard: "H",
      },
      languageSwitcherLabel: "Language",
      langEnglishName: "English",
      langDutchName: "Nederlands",
    },
    app: {
      loadingPreview: (rank) => `Loading preview song #${rank}…`,
      loadingSchedule: "Tuning in to the Top 2000 schedule…",
      syncQuizError: "Unable to sync quiz state",
      verifySessionError: "Unable to verify player session",
      storageBlockedWarning:
        "Your browser is blocking local storage (e.g. Private Browsing or blocked cookies). You can play in this tab, but your session will reset if you reload.",
      footer: (tz) => `Synced with server schedule · Local time zone: ${tz}`,
    },
    header: {
      previewBadge: "Preview Mode · Demo Scoring",
      enterPreview: "Preview Mode",
      exitPreview: "Exit Preview",
      playingAs: "Playing as",
      edit: "Edit",
      editAriaLabel: "Edit display name",
      displayNameLabel: "Display name",
      saving: "Saving…",
      save: "Save",
      cancel: "Cancel",
      updateNameError: "Could not update display name. Please try again.",
      lessBoringBanner: "Now with less boring questions",
    },
    onboarding: {
      title: "Join the Top 2000 Quiz",
      subtitle:
        "Pick a display name for the leaderboard before you start playing. You can change it anytime from the header.",
      displayNameLabel: "Display name",
      placeholder: "e.g. Freddie",
      metaHint: "Shown on the quiz leaderboard",
      submitting: "Joining…",
      submit: "Start playing",
      saveNameError: "Could not save your display name. Please try again.",
    },
    tabs: {
      navLabel: "Quiz navigation",
      quiz: "Current Question",
      leaderboard: "Leaderboard",
    },
    preview: {
      sectionLabel: "Preview mode controls",
      pill: "Preview Mode",
      note: "Demo answers stay separate from the live leaderboard.",
      exit: "Exit Preview",
      prev: (rank) => `← Prev${rank !== undefined ? ` #${rank}` : ""}`,
      prevAria: (canGoPrev, rank) =>
        canGoPrev
          ? `Previous song, rank #${rank}`
          : "Previous song (at opening rank #2000)",
      random: "Random",
      randomAria: "Jump to random song",
      next: (rank) => `${rank !== undefined ? `#${rank} ` : ""}Next →`,
      nextAria: (canGoNext, rank) =>
        canGoNext
          ? `Next song, rank #${rank}`
          : "Next song (at final rank #1)",
      rankLabel: "Rank #",
      go: "Go",
      presetsAria: "Preset ranks",
      errWholeNumber: "Enter a whole number from 1 to 2000.",
      errRange: (min, max) => `Rank must be between ${min} and ${max}.`,
      finalDayToggle: "Final Day 2×",
      finalDayToggleAria: (active) =>
        active
          ? "Disable Final Day double points UI preview"
          : "Preview Final Day double points UI",
    },
    finalDay: {
      headerRibbon: "Final Day · 2× Points",
      bannerAriaLabel: "Final day double points announcement",
      bannerKicker: "Oudejaarsdag · Grand Finale",
      bannerTitle: "Double Points Day!",
      countdownLabel: (time) => `Ends at midnight CET · ${time} left`,
      previewWindowNote: "Active Dec 31 · 00:00–00:00 CET (Preview)",
      chipSpeed: "2× Speed Bonus",
      multiplierTag: "2×",
      leaderboardBadge: "2× Final Day",
    },
    broadcast: {
      preSectionLabel: "Broadcast countdown",
      preHeading: "The Countdown Begins Soon",
      preCopy:
        "NPO Radio 2 Top 2000 kicks off on Christmas morning in the Netherlands. Gather your friends and get ready to play along live.",
      startsLabel: (zone) => `Starts (${zone})`,
      yourTimeLabel: (zone) => `Your Time (${zone})`,
      openingSong: "Opening Song",
      previewCtaCopy:
        "Want to explore the playlist early? Jump to any rank from #2000 to #1 with isolated demo scoring.",
      previewCtaButton: "Try Preview Mode",
      intermissionSectionLabel: "Intermission",
      intermissionHeading: "Short Radio Break",
      intermissionCopy:
        "Between tracks on NPO Radio 2. The next trivia question appears automatically when the next song starts.",
      upNext: "Up Next",
      postSectionLabel: "Broadcast complete",
      postHeading: "Gelukkig Nieuwjaar!",
      postCopy:
        "The 2026 NPO Radio 2 Top 2000 broadcast has concluded. Thanks for playing together across time zones — see you next December!",
      watchWrapupButton: "Watch 2026 Quiz Wrap-Up",
    },
    song: {
      sectionLabel: "Active song trivia",
      rankAria: (rank) => `Rank ${rank}`,
      sourceAria: (label) => `Sync source: ${label}`,
      sourceLabels: {
        live: "Live · NPO Radio 2",
        schedule: "Schedule Estimate",
        preview: "Preview",
      },
      netherlandsLabel: (zone) => `Netherlands (${zone})`,
      yourTimeLabel: (zone) => `Your Time (${zone})`,
      previewProgressAria: "Preview mode — no live timer",
      previewProgressText: "Preview Mode · Any Time",
      triviaQuestion: "Trivia Question",
      speedBonusCountdown: (seconds) => `2× Bonus · ${seconds}s`,
      speedBonusCountdownAria: (seconds) =>
        `Double points speed bonus active, ${seconds} ${seconds === 1 ? "second" : "seconds"} remaining`,
      upNextAria: "Up next",
      upNext: "Up Next",
    },
    progress: {
      ariaLabel: "Song progress",
      elapsed: (time) => `${time} elapsed`,
      left: (time) => `${time} left`,
    },
    answer: {
      matchMethods: {
        variant: "Matched accepted variant",
        fuzzy: "Accepted close spelling",
        partial: "Accepted partial name",
        ai: "Verified by AI judge",
      },
      correctBadge: (points, unit) => `Correct! +${points} ${unit}`,
      wrongBadge: "Not quite · 0 pts",
      yourAnswerLabel: "Your answer:",
      officialAnswerLabel: "Official answer:",
      lockedNote: "Attempt locked for this song (1 attempt per song).",
      needNameError: "Set your display name to submit an answer.",
      emptyError: "Please enter an answer before submitting.",
      submitError: "Could not submit your answer",
      inputLabel: (points, unit) => `Your Answer (${points} ${unit})`,
      inputLabelSpeedBonus: (points, unit) =>
        `Your Answer (${points} ${unit} · 2× Speed Bonus)`,
      inputLabelDoubleDay: (points, unit) =>
        `Your Answer (${points} ${unit} · 2× Final Day)`,
      inputLabelDoubleDaySpeedBonus: (points, unit) =>
        `Your Answer (${points} ${unit} · 2× Final Day + 2× Speed)`,
      speedBonusPill: "2× Speed Bonus",
      doublePointsPill: "2× Final Day",
      placeholder: "Type your answer…",
      submitting: "Checking…",
      submit: "Submit",
      hint: "One attempt per song — make it count!",
    },
    leaderboard: {
      sectionLabel: "Leaderboard standings",
      demoKicker: "Preview Standings — Demo Mode",
      liveKicker: "Live Standings",
      demoTitle: "Preview Standings",
      liveTitle: "Leaderboard",
      refreshAria: "Refresh leaderboard",
      refreshing: "Refreshing…",
      refresh: "Refresh",
      demoPill: "Demo Mode",
      demoBanner:
        "Showing isolated Preview mode scores only — live broadcast standings are unaffected.",
      metaPrefix:
        "Ranked by points, then correct answers, then earliest last correct.",
      updatedAt: (time) => ` · Updated ${time}`,
      loadError: "Unable to load leaderboard",
      loading: "Loading standings…",
      emptyHeading: "No players yet",
      emptyDemo:
        "Try answering a song in Preview mode to appear on the demo standings!",
      emptyLive:
        "Join the quiz and answer a question to take the top spot!",
      podiumAria: "Top 3 players",
      listAria: "Full player rankings",
      youBadge: "You",
      correctOfTotal: (correct, total) => `${correct}/${total} correct`,
      breakdownAria: "Correct answers breakdown",
      breakdownTitle: {
        Easy: "Easy correct",
        Medium: "Medium correct",
        Hard: "Hard correct",
      },
    },
    celebration: {
      kicker: "Bravo!",
      speedBonusPill: "2× Speed Bonus!",
      doublePointsPill: "2× Final Day!",
      finalDaySpeedBonusPill: "2× Final Day + Speed!",
      ariaLabel: (
        points,
        pointsWord,
        difficultyLabel,
        speedBonus,
        doublePoints,
      ) =>
        `Correct! You earned ${points} ${pointsWord}${difficultyLabel ? `, ${difficultyLabel} difficulty` : ""}${doublePoints && speedBonus ? ", 2× Final Day and 2× Speed Bonus" : doublePoints ? ", 2× Final Day" : speedBonus ? ", 2× Speed Bonus" : ""}. Tap or press Escape to dismiss.`,
      hint: "Tap or press Esc to continue",
    },
    wrapup: {
      dialogAriaLabel: "2026 Top 2000 Quiz Wrap-Up",
      progressAriaLabel: "Slideshow progress",
      jumpToSlideAria: (index, total) => `Go to slide ${index} of ${total}`,
      pause: "Pause",
      play: "Play",
      close: "Close wrap-up",
      prev: "Previous",
      next: "Next",
      holdHint: "Hold to pause · Tap sides to navigate",
      previewBadge: "Preview Only — hidden from players",
      previewSources: {
        live: "Live DB",
        demo: "Demo DB",
        mock: "Sample",
      },
      previewSourceGroupAria: "Wrap-up preview data source",
      intro: {
        kicker: "Grand Finale · 2026",
        title: "Quiz Wrap-Up",
        subtitle:
          "2,000 legendary songs, countless quick draws, and plenty of creative spelling. Let us celebrate the highlights of our Top 2000 Quiz!",
        statPlayers: "Players",
        statAnswers: "Answers",
        statCorrect: "Correct",
        statSpeedBonuses: "Speed Bonuses",
      },
      podium: {
        kickers: {
          1: "Champion · 1st Place",
          2: "Runner-Up · 2nd Place",
          3: "Bronze · 3rd Place",
        },
        titles: {
          1: "Grand Winner",
          2: "Second Place",
          3: "Third Place",
        },
        youBadge: "You",
        correctOfTotal: (correct, total) => `${correct}/${total} correct`,
        nameJourneyHeading: "Name Journey",
        originalNameBadge: "Original name",
        unchangedNameNote: "Faithful to their original name from start to finish",
        currentNameBadge: "Final name",
      },
      awards: {
        unclaimed: "No winner qualified yet for this prize.",
        tieLabel: "Shared prize",
        fastestDraw: {
          kicker: "Special Prize",
          title: "Fastest Draw",
          subtitle: "Quickest trigger finger with the most 2× speed bonus answers.",
          stat: (count) => `${count} speed ${count === 1 ? "bonus" : "bonuses"}`,
        },
        sharpShooter: {
          kicker: "Special Prize",
          title: "Sharp Shooter",
          subtitle: "Steadiest aim with the highest accuracy rate.",
          stat: (accuracyPct) =>
            `${Number.isInteger(accuracyPct) ? accuracyPct : accuracyPct.toFixed(1)}% accuracy`,
          accuracy: (correct, total) => `${correct}/${total} correct`,
          thresholdNote: (minAnswers) => `Minimum ${minAnswers} ${minAnswers === 1 ? "answer" : "answers"} to qualify`,
        },
        trueGrit: {
          kicker: "Special Prize",
          title: "True Grit",
          subtitle: "Unwavering dedication with the most total answers submitted.",
          stat: (count) => `${count} total ${count === 1 ? "answer" : "answers"}`,
          correctNote: (correct) => `${correct} correct along the way`,
        },
        stormTrooper: {
          kicker: "Special Prize",
          title: "Storm Trooper",
          subtitle: "Always close to the target — most accepted typos in answers.",
          stat: (count) => `${count} ${count === 1 ? "typo" : "typos"}`,
          examplesHeading: "Memorable Typos",
          songRankTag: (rank) => `#${rank}`,
        },
      },
      progression: {
        kicker: "Your Journey",
        title: "Points Progression",
        rankLabel: "Final Rank",
        rankValue: (rank, total) => `#${rank} of ${total}`,
        correctLabel: "Correct",
        bestDayLabel: "Best Day",
        bestDayNone: "—",
        finalDayShort: "2×",
        emptyNoAnswers: "No answers submitted yet",
        emptyZeroPoints: "No points scored yet",
        chartAriaLabel: (points, correct, rank, totalPlayers) =>
          `Cumulative points progression graph ending at ${points} points with ${correct} correct answers, ranked ${rank} of ${totalPlayers}.`,
        chartEmptyAriaLabel: "Points progression graph with no points scored yet.",
        difficultyStripAria: (
          easyPts,
          easySpeed,
          mediumPts,
          mediumSpeed,
          hardPts,
          hardSpeed,
        ) =>
          `Points by difficulty: Easy ${easyPts} (${easySpeed} from speed bonuses), Medium ${mediumPts} (${mediumSpeed} from speed bonuses), Hard ${hardPts} (${hardSpeed} from speed bonuses).`,
        speedBonusStripKey: (formattedPoints) =>
          `Striped = 2× speed bonus (+${formattedPoints})`,
      },
      summary: {
        kicker: "Gelukkig Nieuwjaar!",
        title: "2026 Hall of Fame",
        subtitle: "Thank you for playing together across time zones.",
        championLabel: "Champion",
        replay: "Replay",
        viewLeaderboard: "Leaderboard",
        close: "Close",
      },
    },
    errors: {
      ALREADY_SUBMITTED: "You have already submitted an answer for this song",
      SONG_NOT_STARTED: "This song has not started yet",
      SUBMISSION_WINDOW_CLOSED: "Submission window for this song has closed",
      PLAYER_NOT_FOUND: "Player not found",
      SONG_NOT_FOUND: "Song not found",
      DISPLAY_NAME_EMPTY: "Please enter a display name.",
      DISPLAY_NAME_TOO_LONG: (max) =>
        `Display name must be ${max} characters or fewer.`,
      ANSWER_EMPTY: "Please enter an answer before submitting.",
      ANSWER_TOO_LONG: (max) => `Answer must be ${max} characters or fewer.`,
    },
  },
  nl: {
    common: {
      localFallback: "Lokaal",
      ptSingular: "pt",
      ptPlural: "ptn",
      pointSingular: "punt",
      pointPlural: "punten",
      difficulty: {
        Easy: "Makkelijk",
        Medium: "Gemiddeld",
        Hard: "Moeilijk",
      },
      difficultyShort: {
        Easy: "Ma",
        Medium: "Ge",
        Hard: "Mo",
      },
      languageSwitcherLabel: "Taal",
      langEnglishName: "English",
      langDutchName: "Nederlands",
    },
    app: {
      loadingPreview: (rank) => `Voorbeeldnummer #${rank} laden…`,
      loadingSchedule: "Afstemmen op het Top 2000-schema…",
      syncQuizError: "Kan de quizstatus niet synchroniseren",
      verifySessionError: "Kan je spelerssessie niet verifiëren",
      storageBlockedWarning:
        "Je browser blokkeert lokale opslag (bijv. privémodus of geblokkeerde cookies). Je kunt in dit tabblad spelen, maar je sessie gaat verloren als je de pagina herlaadt.",
      footer: (tz) => `Gesynchroniseerd met het serverschema · Lokale tijdzone: ${tz}`,
    },
    header: {
      previewBadge: "Voorbeeldmodus · Demo-score",
      enterPreview: "Voorbeeldmodus",
      exitPreview: "Voorbeeld sluiten",
      playingAs: "Speelt als",
      edit: "Wijzig",
      editAriaLabel: "Weergavenaam wijzigen",
      displayNameLabel: "Weergavenaam",
      saving: "Opslaan…",
      save: "Opslaan",
      cancel: "Annuleren",
      updateNameError:
        "Kan je weergavenaam niet bijwerken. Probeer het opnieuw.",
      lessBoringBanner: "Nu met minder saaie vragen",
    },
    onboarding: {
      title: "Speel mee met de Top 2000 Quiz",
      subtitle:
        "Kies een weergavenaam voor de ranglijst voordat je begint. Je kunt deze altijd wijzigen in de koptekst.",
      displayNameLabel: "Weergavenaam",
      placeholder: "bijv. Freddie",
      metaHint: "Zichtbaar op de ranglijst",
      submitting: "Deelnemen…",
      submit: "Start met spelen",
      saveNameError:
        "Kan je weergavenaam niet opslaan. Probeer het opnieuw.",
    },
    tabs: {
      navLabel: "Quiznavigatie",
      quiz: "Huidige vraag",
      leaderboard: "Ranglijst",
    },
    preview: {
      sectionLabel: "Bediening voorbeeldmodus",
      pill: "Voorbeeldmodus",
      note: "Demo-antwoorden blijven gescheiden van de live ranglijst.",
      exit: "Voorbeeld sluiten",
      prev: (rank) => `← Vorige${rank !== undefined ? ` #${rank}` : ""}`,
      prevAria: (canGoPrev, rank) =>
        canGoPrev
          ? `Vorig nummer, positie #${rank}`
          : "Vorig nummer (bij openingspositie #2000)",
      random: "Willekeurig",
      randomAria: "Ga naar een willekeurig nummer",
      next: (rank) => `${rank !== undefined ? `#${rank} ` : ""}Volgende →`,
      nextAria: (canGoNext, rank) =>
        canGoNext
          ? `Volgend nummer, positie #${rank}`
          : "Volgend nummer (bij nummer #1)",
      rankLabel: "Positie #",
      go: "Ga",
      presetsAria: "Voorkeursposities",
      errWholeNumber: "Vul een geheel getal tussen 1 en 2000 in.",
      errRange: (min, max) => `Positie moet tussen ${min} en ${max} liggen.`,
      finalDayToggle: "Finaledag 2×",
      finalDayToggleAria: (active) =>
        active
          ? "Sluit het voorbeeld van de Finaledag met dubbele punten"
          : "Bekijk een voorbeeld van de Finaledag met dubbele punten",
    },
    finalDay: {
      headerRibbon: "Finaledag · 2× Punten",
      bannerAriaLabel: "Aankondiging dubbele punten finaledag",
      bannerKicker: "Oudejaarsdag · Grote Finale",
      bannerTitle: "Dubbele Punten Dag!",
      countdownLabel: (time) => `Tot middernacht CET · nog ${time}`,
      previewWindowNote: "Actief op 31 dec · 00:00–00:00 CET (Voorbeeld)",
      chipSpeed: "2× Snelheidsbonus",
      multiplierTag: "2×",
      leaderboardBadge: "2× Finaledag",
    },
    broadcast: {
      preSectionLabel: "Aftellen naar de uitzending",
      preHeading: "Het aftellen begint binnenkort",
      preCopy:
        "De NPO Radio 2 Top 2000 start op eerste kerstdag in Nederland. Verzamel je vrienden en maak je klaar om live mee te spelen.",
      startsLabel: (zone) => `Begint (${zone})`,
      yourTimeLabel: (zone) => `Jouw tijd (${zone})`,
      openingSong: "Openingsnummer",
      previewCtaCopy:
        "Wil je de lijst alvast verkennen? Spring naar elke positie van #2000 tot #1 met aparte demo-scores.",
      previewCtaButton: "Probeer voorbeeldmodus",
      intermissionSectionLabel: "Pauze",
      intermissionHeading: "Korte radiopauze",
      intermissionCopy:
        "Tussen twee nummers op NPO Radio 2. De volgende quizvraag verschijnt automatisch zodra het volgende nummer begint.",
      upNext: "Hierna",
      postSectionLabel: "Uitzending afgelopen",
      postHeading: "Gelukkig Nieuwjaar!",
      postCopy:
        "De NPO Radio 2 Top 2000 van 2026 is afgelopen. Bedankt voor het meespelen over alle tijdzones — tot volgende december!",
      watchWrapupButton: "Bekijk de Quiz Wrap-Up 2026",
    },
    song: {
      sectionLabel: "Actieve muziekvraag",
      rankAria: (rank) => `Positie ${rank}`,
      sourceAria: (label) => `Bron: ${label}`,
      sourceLabels: {
        live: "Live · NPO Radio 2",
        schedule: "Geschat schema",
        preview: "Voorbeeld",
      },
      netherlandsLabel: (zone) => `Nederland (${zone})`,
      yourTimeLabel: (zone) => `Jouw tijd (${zone})`,
      previewProgressAria: "Voorbeeldmodus — geen live timer",
      previewProgressText: "Voorbeeldmodus · Altijd te spelen",
      triviaQuestion: "Quizvraag",
      speedBonusCountdown: (seconds) => `2× Bonus · ${seconds}s`,
      speedBonusCountdownAria: (seconds) =>
        `Snelheidsbonus voor dubbele punten actief, nog ${seconds} ${seconds === 1 ? "seconde" : "seconden"}`,
      upNextAria: "Hierna",
      upNext: "Hierna",
    },
    progress: {
      ariaLabel: "Voortgang van het nummer",
      elapsed: (time) => `${time} verstreken`,
      left: (time) => `${time} resterend`,
    },
    answer: {
      matchMethods: {
        variant: "Geaccepteerde variant",
        fuzzy: "Kleine spelfout geaccepteerd",
        partial: "Gedeeltelijke naam geaccepteerd",
        ai: "Goedgekeurd door AI-jury",
      },
      correctBadge: (points, unit) => `Goed! +${points} ${unit}`,
      wrongBadge: "Helaas · 0 ptn",
      yourAnswerLabel: "Jouw antwoord:",
      officialAnswerLabel: "Officieel antwoord:",
      lockedNote: "Antwoord vastgelegd voor dit nummer (1 poging per nummer).",
      needNameError: "Stel eerst je weergavenaam in om te antwoorden.",
      emptyError: "Vul eerst een antwoord in voordat je verzendt.",
      submitError: "Kon je antwoord niet verzenden",
      inputLabel: (points, unit) => `Jouw antwoord (${points} ${unit})`,
      inputLabelSpeedBonus: (points, unit) =>
        `Jouw antwoord (${points} ${unit} · 2× Snelheidsbonus)`,
      inputLabelDoubleDay: (points, unit) =>
        `Jouw antwoord (${points} ${unit} · 2× Finaledag)`,
      inputLabelDoubleDaySpeedBonus: (points, unit) =>
        `Jouw antwoord (${points} ${unit} · 2× Finaledag + 2× Snelheid)`,
      speedBonusPill: "2× Snelheidsbonus",
      doublePointsPill: "2× Finaledag",
      placeholder: "Typ je antwoord…",
      submitting: "Controleren…",
      submit: "Verzend",
      hint: "Eén poging per nummer — maak er iets moois van!",
    },
    leaderboard: {
      sectionLabel: "Ranglijst",
      demoKicker: "Voorbeeldstand — Demo-modus",
      liveKicker: "Live stand",
      demoTitle: "Voorbeeldstand",
      liveTitle: "Ranglijst",
      refreshAria: "Ranglijst vernieuwen",
      refreshing: "Vernieuwen…",
      refresh: "Vernieuw",
      demoPill: "Demo-modus",
      demoBanner:
        "Toont alleen aparte voorbeeldscores — de live stand blijft ongewijzigd.",
      metaPrefix:
        "Gerangschikt op punten, daarna aantal goed, daarna vroegste laatste goede antwoord.",
      updatedAt: (time) => ` · Bijgewerkt ${time}`,
      loadError: "Kan de ranglijst niet laden",
      loading: "Stand laden…",
      emptyHeading: "Nog geen spelers",
      emptyDemo:
        "Beantwoord een vraag in de voorbeeldmodus om in de demo-stand te verschijnen!",
      emptyLive:
        "Doe mee en beantwoord een vraag om bovenaan te komen!",
      podiumAria: "Top 3 spelers",
      listAria: "Volledige ranglijst",
      youBadge: "Jij",
      correctOfTotal: (correct, total) => `${correct}/${total} goed`,
      breakdownAria: "Overzicht goede antwoorden",
      breakdownTitle: {
        Easy: "Makkelijk goed",
        Medium: "Gemiddeld goed",
        Hard: "Moeilijk goed",
      },
    },
    celebration: {
      kicker: "Bravo!",
      speedBonusPill: "2× Snelheidsbonus!",
      doublePointsPill: "2× Finaledag!",
      finalDaySpeedBonusPill: "2× Finale + Snelheid!",
      ariaLabel: (
        points,
        pointsWord,
        difficultyLabel,
        speedBonus,
        doublePoints,
      ) =>
        `Goed! Je verdient ${points} ${pointsWord}${difficultyLabel ? `, ${difficultyLabel.toLowerCase()} niveau` : ""}${doublePoints && speedBonus ? ", 2× Finaledag en 2× Snelheidsbonus" : doublePoints ? ", 2× Finaledag" : speedBonus ? ", 2× Snelheidsbonus" : ""}. Tik of druk op Escape om te sluiten.`,
      hint: "Tik of druk op Esc om door te gaan",
    },
    wrapup: {
      dialogAriaLabel: "Top 2000 Quiz Wrap-Up 2026",
      progressAriaLabel: "Voortgang van de diashow",
      jumpToSlideAria: (index, total) => `Ga naar kaart ${index} van ${total}`,
      pause: "Pauze",
      play: "Afspelen",
      close: "Sluit wrap-up",
      prev: "Vorige",
      next: "Volgende",
      holdHint: "Houd ingedrukt om te pauzeren · Tik zijkanten om te bladeren",
      previewBadge: "Alleen voorbeeld — verborgen voor spelers",
      previewSources: {
        live: "Live DB",
        demo: "Demo DB",
        mock: "Voorbeeld",
      },
      previewSourceGroupAria: "Gegevensbron voor wrap-up voorbeeld",
      intro: {
        kicker: "Grote Finale · 2026",
        title: "Quiz Wrap-Up",
        subtitle:
          "2.000 legendarische nummers, razendsnelle antwoorden en creatief typwerk. Laten we de hoogtepunten van onze Top 2000 Quiz vieren!",
        statPlayers: "Spelers",
        statAnswers: "Antwoorden",
        statCorrect: "Goed",
        statSpeedBonuses: "Snelheidsbonussen",
      },
      podium: {
        kickers: {
          1: "Kampioen · 1e plaats",
          2: "Runner-up · 2e plaats",
          3: "Brons · 3e plaats",
        },
        titles: {
          1: "Grote Winnaar",
          2: "Tweede Plaats",
          3: "Derde Plaats",
        },
        youBadge: "Jij",
        correctOfTotal: (correct, total) => `${correct}/${total} goed`,
        nameJourneyHeading: "Naamgeschiedenis",
        originalNameBadge: "Eerste naam",
        unchangedNameNote: "Van begin tot eind trouw gebleven aan de eerste naam",
        currentNameBadge: "Eindnaam",
      },
      awards: {
        unclaimed: "Nog geen winnaar voor deze prijs.",
        tieLabel: "Gedeelde prijs",
        fastestDraw: {
          kicker: "Speciale Prijs",
          title: "Snelste Trekker",
          subtitle: "De vlotste vingers met de meeste 2× snelheidsbonussen.",
          stat: (count) => `${count} ${count === 1 ? "snelheidsbonus" : "snelheidsbonussen"}`,
        },
        sharpShooter: {
          kicker: "Speciale Prijs",
          title: "Scherpschutter",
          subtitle: "De vaste hand met het hoogste percentage goede antwoorden.",
          stat: (accuracyPct) =>
            `${Number.isInteger(accuracyPct) ? accuracyPct : accuracyPct.toFixed(1).replace(".", ",")}% raak`,
          accuracy: (correct, total) => `${correct}/${total} goed`,
          thresholdNote: (minAnswers) => `Minimaal ${minAnswers} ${minAnswers === 1 ? "antwoord" : "antwoorden"} om mee te doen`,
        },
        trueGrit: {
          kicker: "Speciale Prijs",
          title: "IJzeren Doorzetter",
          subtitle: "Onverzettelijke inzet met de meeste ingezonden antwoorden.",
          stat: (count) => `${count} ${count === 1 ? "antwoord" : "antwoorden"} totaal`,
          correctNote: (correct) => `Waarvan ${correct} goed beantwoord`,
        },
        stormTrooper: {
          kicker: "Speciale Prijs",
          title: "Storm Trooper",
          subtitle: "Altijd dichtbij het doel — de meeste geaccepteerde typfouten.",
          stat: (count) => `${count} ${count === 1 ? "typfout" : "typfouten"}`,
          examplesHeading: "Onvergetelijke typfouten",
          songRankTag: (rank) => `#${rank}`,
        },
      },
      progression: {
        kicker: "Jouw Reis",
        title: "Puntenverloop",
        rankLabel: "Eindstand",
        rankValue: (rank, total) => `#${rank} van ${total}`,
        correctLabel: "Goed",
        bestDayLabel: "Beste dag",
        bestDayNone: "—",
        finalDayShort: "2×",
        emptyNoAnswers: "Nog geen antwoorden ingediend",
        emptyZeroPoints: "Nog geen punten gescoord",
        chartAriaLabel: (points, correct, rank, totalPlayers) =>
          `Grafiek van je cumulatieve puntenverloop, eindigend op ${points} punten met ${correct} goede antwoorden, nummer ${rank} van ${totalPlayers}.`,
        chartEmptyAriaLabel: "Grafiek van je puntenverloop zonder gescoorde punten.",
        difficultyStripAria: (
          easyPts,
          easySpeed,
          mediumPts,
          mediumSpeed,
          hardPts,
          hardSpeed,
        ) =>
          `Punten per moeilijkheidsgraad: Makkelijk ${easyPts} (${easySpeed} uit snelheidsbonussen), Gemiddeld ${mediumPts} (${mediumSpeed} uit snelheidsbonussen), Moeilijk ${hardPts} (${hardSpeed} uit snelheidsbonussen).`,
        speedBonusStripKey: (formattedPoints) =>
          `Gestreept = 2× snelheidsbonus (+${formattedPoints})`,
      },
      summary: {
        kicker: "Gelukkig Nieuwjaar!",
        title: "Eregalerij 2026",
        subtitle: "Bedankt voor het meespelen over alle tijdzones.",
        championLabel: "Kampioen",
        replay: "Opnieuw",
        viewLeaderboard: "Ranglijst",
        close: "Sluiten",
      },
    },
    errors: {
      ALREADY_SUBMITTED: "Je hebt al een antwoord ingediend voor dit nummer",
      SONG_NOT_STARTED: "Dit nummer is nog niet begonnen",
      SUBMISSION_WINDOW_CLOSED: "De inzendtermijn voor dit nummer is gesloten",
      PLAYER_NOT_FOUND: "Speler niet gevonden",
      SONG_NOT_FOUND: "Nummer niet gevonden",
      DISPLAY_NAME_EMPTY: "Vul een weergavenaam in.",
      DISPLAY_NAME_TOO_LONG: (max) =>
        `Weergavenaam mag maximaal ${max} tekens lang zijn.`,
      ANSWER_EMPTY: "Vul eerst een antwoord in voordat je verzendt.",
      ANSWER_TOO_LONG: (max) =>
        `Antwoord mag maximaal ${max} tekens lang zijn.`,
    },
  },
};

export function formatDifficulty(t: Translations, difficulty: Difficulty): string {
  return t.common.difficulty[difficulty];
}

export function formatPointsShort(t: Translations, points: number): string {
  return `${points} ${points === 1 ? t.common.ptSingular : t.common.ptPlural}`;
}

export function formatPointsFull(t: Translations, points: number): string {
  return `${points} ${points === 1 ? t.common.pointSingular : t.common.pointPlural}`;
}

export function translateApiError(
  t: Translations,
  err: unknown,
  fallback: string,
  maxLengths?: { displayName?: number; answer?: number },
): string {
  if (err instanceof ApiError && err.code) {
    switch (err.code) {
      case "ALREADY_SUBMITTED":
        return t.errors.ALREADY_SUBMITTED;
      case "SONG_NOT_STARTED":
        return t.errors.SONG_NOT_STARTED;
      case "SUBMISSION_WINDOW_CLOSED":
        return t.errors.SUBMISSION_WINDOW_CLOSED;
      case "PLAYER_NOT_FOUND":
        return t.errors.PLAYER_NOT_FOUND;
      case "SONG_NOT_FOUND":
        return t.errors.SONG_NOT_FOUND;
      case "DISPLAY_NAME_EMPTY":
        return t.errors.DISPLAY_NAME_EMPTY;
      case "DISPLAY_NAME_TOO_LONG":
        return t.errors.DISPLAY_NAME_TOO_LONG(maxLengths?.displayName ?? 40);
      case "ANSWER_EMPTY":
        return t.errors.ANSWER_EMPTY;
      case "ANSWER_TOO_LONG":
        return t.errors.ANSWER_TOO_LONG(maxLengths?.answer ?? 300);
      default:
        break;
    }
  }
  if (err instanceof Error && err.message.length > 0) {
    return err.message;
  }
  return fallback;
}
