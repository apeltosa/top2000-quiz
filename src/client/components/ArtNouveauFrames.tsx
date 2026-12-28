import { useId } from "react";
import type { BroadcastStatus } from "../../shared/types.ts";

export interface CornerFlourishesProps {
  variant?: "gold" | "emerald" | "burgundy";
}

function CornerMotif({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 40"
      width="32"
      height="32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 37V19C3 10.2 10.2 3 19 3H37"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M7.5 31C7.5 18 14.5 7.5 31 7.5"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.78"
      />
      <path
        d="M11 22C11 15 15 11 22 11C17.5 11.8 14.5 14.5 13 18.5C12.2 20.6 11.5 21.5 11 22Z"
        fill="currentColor"
        opacity="0.42"
      />
      <circle cx="10.5" cy="10.5" r="2.2" fill="currentColor" opacity="0.9" />
      <circle cx="5.5" cy="19" r="1.2" fill="currentColor" opacity="0.65" />
      <circle cx="19" cy="5.5" r="1.2" fill="currentColor" opacity="0.65" />
    </svg>
  );
}

export function CornerFlourishes({ variant = "gold" }: CornerFlourishesProps) {
  const toneClass = `nouveau-corners nouveau-corners-${variant}`;
  return (
    <div className={toneClass} aria-hidden="true">
      <CornerMotif className="nouveau-corner nouveau-corner-tl" />
      <CornerMotif className="nouveau-corner nouveau-corner-tr" />
      <CornerMotif className="nouveau-corner nouveau-corner-bl" />
      <CornerMotif className="nouveau-corner nouveau-corner-br" />
    </div>
  );
}

export interface StainedGlassCrestProps {
  compact?: boolean;
}

export function StainedGlassCrest({ compact = false }: StainedGlassCrestProps) {
  const uid = useId();
  const goldId = `${uid}-gold`;
  const emeraldId = `${uid}-emerald`;
  const burgundyId = `${uid}-burgundy`;
  const width = compact ? 136 : 196;
  const height = compact ? 42 : 58;

  return (
    <div
      className={`stained-glass-crest${compact ? " stained-glass-crest-compact" : ""}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 220 66"
        width={width}
        height={height}
        fill="none"
        className="stained-glass-crest-svg"
      >
        <defs>
          <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F0D48B" />
            <stop offset="48%" stopColor="#C89B3C" />
            <stop offset="100%" stopColor="#8F6B20" />
          </linearGradient>
          <linearGradient id={emeraldId} x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#0A3530" />
            <stop offset="55%" stopColor="#16645B" />
            <stop offset="100%" stopColor="#2B8477" />
          </linearGradient>
          <linearGradient id={burgundyId} x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#4F1324" />
            <stop offset="100%" stopColor="#94324E" />
          </linearGradient>
        </defs>

        {/* Horizontal whiplash stems */}
        <path
          d="M8 54C34 54 44 38 72 38C82 38 88 42 94 46"
          stroke={`url(#${goldId})`}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M212 54C186 54 176 38 148 38C138 38 132 42 126 46"
          stroke={`url(#${goldId})`}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M20 58H200"
          stroke={`url(#${goldId})`}
          strokeWidth="1"
          opacity="0.7"
        />

        {/* Side stained-glass peacock feathers */}
        <path
          d="M68 54C64 36 74 22 92 18C90 34 83 46 68 54Z"
          fill={`url(#${emeraldId})`}
          stroke={`url(#${goldId})`}
          strokeWidth="1.4"
        />
        <path
          d="M152 54C156 36 146 22 128 18C130 34 137 46 152 54Z"
          fill={`url(#${emeraldId})`}
          stroke={`url(#${goldId})`}
          strokeWidth="1.4"
        />

        {/* Outer burgundy glass petals */}
        <path
          d="M83 54C79 34 90 16 110 8C130 16 141 34 137 54Z"
          fill={`url(#${burgundyId})`}
          stroke={`url(#${goldId})`}
          strokeWidth="1.5"
        />

        {/* Central stained-glass arch */}
        <path
          d="M93 56C91 38 98 24 110 15C122 24 129 38 127 56Z"
          fill={`url(#${emeraldId})`}
          stroke={`url(#${goldId})`}
          strokeWidth="1.6"
        />

        {/* Inner golden arch rib */}
        <path
          d="M101 56C100 43 103 33 110 26C117 33 120 43 119 56"
          stroke={`url(#${goldId})`}
          strokeWidth="1.2"
          opacity="0.92"
        />
        <path d="M110 15V56" stroke={`url(#${goldId})`} strokeWidth="1" opacity="0.65" />

        {/* Peacock eye jewel */}
        <ellipse
          cx="110"
          cy="41"
          rx="6.2"
          ry="8.2"
          fill="#F6EFE0"
          stroke={`url(#${goldId})`}
          strokeWidth="1.4"
        />
        <ellipse cx="110" cy="41.5" rx="3.4" ry="4.8" fill="#0F4C45" />
        <circle cx="110" cy="40.5" r="1.7" fill="#E6C26E" />

        {/* Crown diamond & side buds */}
        <path
          d="M110 2L114 7.5L110 13L106 7.5L110 2Z"
          fill="#E6C26E"
          stroke="#8F6B20"
          strokeWidth="0.9"
        />
        <circle cx="77" cy="39" r="2.2" fill="#E6C26E" />
        <circle cx="143" cy="39" r="2.2" fill="#E6C26E" />
        <circle cx="45" cy="47" r="1.8" fill="#E6C26E" opacity="0.85" />
        <circle cx="175" cy="47" r="1.8" fill="#E6C26E" opacity="0.85" />
        <circle cx="14" cy="54" r="2" fill="#E6C26E" opacity="0.7" />
        <circle cx="206" cy="54" r="2" fill="#E6C26E" opacity="0.7" />
      </svg>
    </div>
  );
}

export interface OrnamentalDividerProps {
  variant?: "gold" | "emerald" | "muted";
  className?: string;
}

export function OrnamentalDivider({
  variant = "gold",
  className = "",
}: OrnamentalDividerProps) {
  return (
    <div
      className={`ornamental-divider ornamental-divider-${variant}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      <span className="ornamental-divider-line" />
      <svg
        viewBox="0 0 64 16"
        width="56"
        height="14"
        fill="none"
        className="ornamental-divider-gem"
      >
        <path
          d="M2 8C10 8 15 3 22 3C26 3 29 5.5 32 8C29 10.5 26 13 22 13C15 13 10 8 2 8Z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M62 8C54 8 49 3 42 3C38 3 35 5.5 32 8C35 10.5 38 13 42 13C49 13 54 8 62 8Z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M32 1.8L37 8L32 14.2L27 8L32 1.8Z"
          fill="currentColor"
          opacity="0.92"
        />
        <circle cx="32" cy="8" r="1.8" fill="#FBF7EC" />
      </svg>
      <span className="ornamental-divider-line" />
    </div>
  );
}

export interface RankMedallionProps {
  rank: number;
  ariaLabel?: string;
}

const MEDALLION_RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

export function RankMedallion({ rank, ariaLabel }: RankMedallionProps) {
  const brassId = `${useId()}-brass`;
  const rankText = `#${rank}`;
  const isCompactFont = rank >= 1000;

  return (
    <div className="rank-medallion" aria-label={ariaLabel ?? `Rank ${rank}`}>
      <svg
        className="rank-medallion-ring"
        viewBox="0 0 80 80"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={brassId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F0D48B" />
            <stop offset="50%" stopColor="#C89B3C" />
            <stop offset="100%" stopColor="#8F6B20" />
          </linearGradient>
        </defs>
        <circle
          cx="40"
          cy="40"
          r="35.5"
          stroke={`url(#${brassId})`}
          strokeWidth="1.5"
          strokeDasharray="3 3"
          opacity="0.88"
        />
        <circle
          cx="40"
          cy="40"
          r="31.5"
          stroke={`url(#${brassId})`}
          strokeWidth="2.2"
        />
        {MEDALLION_RAYS.map((deg) => (
          <g key={deg} transform={`rotate(${deg} 40 40)`}>
            <path d="M40 2.5L42.2 6.8L40 9.6L37.8 6.8Z" fill={`url(#${brassId})`} />
            <circle cx="40" cy="11.5" r="1.2" fill="#8F6B20" />
          </g>
        ))}
      </svg>
      <span
        className={`rank-pill rank-medallion-core${isCompactFont ? " rank-medallion-core-sm" : ""}`}
      >
        {rankText}
      </span>
    </div>
  );
}

export function LaurelCrown() {
  return (
    <svg
      className="podium-icon podium-icon-crown"
      viewBox="0 0 56 34"
      width="42"
      height="26"
      fill="none"
      aria-hidden="true"
    >
      {/* Left laurel sprig */}
      <path
        d="M15 29C7 26 4 19 6 10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <ellipse cx="6.2" cy="14" rx="2.6" ry="1.3" transform="rotate(-35 6.2 14)" fill="currentColor" opacity="0.85" />
      <ellipse cx="6.8" cy="20" rx="2.7" ry="1.3" transform="rotate(-12 6.8 20)" fill="currentColor" opacity="0.85" />
      <ellipse cx="10.2" cy="25.2" rx="2.7" ry="1.3" transform="rotate(20 10.2 25.2)" fill="currentColor" opacity="0.85" />

      {/* Right laurel sprig */}
      <path
        d="M41 29C49 26 52 19 50 10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <ellipse cx="49.8" cy="14" rx="2.6" ry="1.3" transform="rotate(35 49.8 14)" fill="currentColor" opacity="0.85" />
      <ellipse cx="49.2" cy="20" rx="2.7" ry="1.3" transform="rotate(12 49.2 20)" fill="currentColor" opacity="0.85" />
      <ellipse cx="45.8" cy="25.2" rx="2.7" ry="1.3" transform="rotate(-20 45.8 25.2)" fill="currentColor" opacity="0.85" />

      {/* Belle Époque crown */}
      <path
        d="M16 24L13.5 11.5L22 17L28 6.5L34 17L42.5 11.5L40 24H16Z"
        fill="currentColor"
        stroke="#8F6B20"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <rect x="15.5" y="25.5" width="25" height="3" rx="1.5" fill="currentColor" />
      <circle cx="28" cy="5.5" r="2" fill="currentColor" />
      <circle cx="13.5" cy="10.5" r="1.5" fill="currentColor" />
      <circle cx="42.5" cy="10.5" r="1.5" fill="currentColor" />
      <circle cx="28" cy="19.5" r="2" fill="#FBF7EC" />
    </svg>
  );
}

export function LaurelMedal({ rank }: { rank: 2 | 3 }) {
  return (
    <svg
      className="podium-icon podium-icon-medal"
      viewBox="0 0 42 32"
      width="34"
      height="26"
      fill="none"
      aria-hidden="true"
    >
      {/* Left laurel */}
      <path
        d="M12 27C6 24 4.5 17.5 6.5 10"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.8"
      />
      <ellipse cx="6.2" cy="16.2" rx="2.2" ry="1.1" transform="rotate(-25 6.2 16.2)" fill="currentColor" opacity="0.72" />
      <ellipse cx="8.5" cy="22.4" rx="2.2" ry="1.1" transform="rotate(14 8.5 22.4)" fill="currentColor" opacity="0.72" />

      {/* Right laurel */}
      <path
        d="M30 27C36 24 37.5 17.5 35.5 10"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.8"
      />
      <ellipse cx="35.8" cy="16.2" rx="2.2" ry="1.1" transform="rotate(25 35.8 16.2)" fill="currentColor" opacity="0.72" />
      <ellipse cx="33.5" cy="22.4" rx="2.2" ry="1.1" transform="rotate(-14 33.5 22.4)" fill="currentColor" opacity="0.72" />

      {/* Ribbon & medallion */}
      <path d="M16 3H26L23 10H19L16 3Z" fill="currentColor" opacity="0.6" />
      <circle cx="21" cy="19" r="8.5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="21" cy="19" r="6.4" stroke="currentColor" strokeWidth="0.9" opacity="0.55" />
      <text
        x="21"
        y="22.6"
        textAnchor="middle"
        fontSize="10"
        fontWeight="700"
        fill="currentColor"
        fontFamily="Cormorant Garamond, Georgia, serif"
      >
        {rank}
      </text>
    </svg>
  );
}

export function RadioSalonIcon({
  status,
}: {
  status: Exclude<BroadcastStatus, "playing">;
}) {
  if (status === "pre_broadcast") {
    return (
      <div className="state-emblem" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="58" height="58" fill="none">
          <circle cx="32" cy="32" r="27" stroke="#C89B3C" strokeWidth="1.6" strokeDasharray="3 3" />
          <circle cx="32" cy="32" r="21" fill="#0F4C45" stroke="#C89B3C" strokeWidth="2" />
          <path d="M32 18V32L41 37" stroke="#E6C26E" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="32" cy="32" r="2.8" fill="#E6C26E" />
          <circle cx="32" cy="14" r="1.4" fill="#E6C26E" />
          <circle cx="50" cy="32" r="1.4" fill="#E6C26E" />
          <circle cx="32" cy="50" r="1.4" fill="#E6C26E" />
          <circle cx="14" cy="32" r="1.4" fill="#E6C26E" />
        </svg>
      </div>
    );
  }

  if (status === "intermission") {
    return (
      <div className="state-emblem" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="58" height="58" fill="none">
          <circle cx="32" cy="32" r="27" stroke="#C89B3C" strokeWidth="1.6" strokeDasharray="4 3" />
          <circle cx="32" cy="32" r="21" fill="#0F4C45" stroke="#C89B3C" strokeWidth="2" />
          <path d="M18 32C22 21 42 21 46 32" stroke="#E6C26E" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M22 36C25 28 39 28 42 36" stroke="#E6C26E" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
          <circle cx="32" cy="40" r="3.6" fill="#E6C26E" />
          <path d="M32 43.6V48" stroke="#E6C26E" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <div className="state-emblem" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="58" height="58" fill="none">
        <circle cx="32" cy="32" r="27" stroke="#C89B3C" strokeWidth="1.6" strokeDasharray="2 3" />
        <circle cx="32" cy="32" r="21" fill="#6E1D34" stroke="#E6C26E" strokeWidth="2" />
        <path
          d="M32 15L35.4 26.2L46.5 22.8L38.6 31L46.5 39.2L35.4 35.8L32 47L28.6 35.8L17.5 39.2L25.4 31L17.5 22.8L28.6 26.2L32 15Z"
          fill="#E6C26E"
          opacity="0.92"
        />
        <circle cx="32" cy="31" r="4" fill="#FBF7EC" />
      </svg>
    </div>
  );
}

export function FinaleStarbursts() {
  return (
    <div className="finale-starbursts" aria-hidden="true">
      <svg
        className="finale-starburst finale-starburst-left"
        viewBox="0 0 96 96"
        width="88"
        height="88"
        fill="none"
      >
        <path
          d="M48 6L52 38L48 48L44 38Z M48 90L44 58L48 48L52 58Z M6 48L38 44L48 48L38 52Z M90 48L58 52L48 48L58 44Z"
          fill="currentColor"
          opacity="0.82"
        />
        <path
          d="M18 18L42 39L48 48L39 42Z M78 18L57 42L48 48L54 39Z M18 78L39 54L48 48L42 57Z M78 78L54 57L48 48L57 54Z"
          fill="currentColor"
          opacity="0.55"
        />
        <circle cx="48" cy="48" r="5" fill="#FFF3C8" opacity="0.9" />
        <circle cx="24" cy="14" r="2.2" fill="#FFF3C8" opacity="0.7" />
        <circle cx="76" cy="28" r="1.8" fill="currentColor" opacity="0.75" />
        <circle cx="15" cy="64" r="1.8" fill="currentColor" opacity="0.65" />
      </svg>
      <svg
        className="finale-starburst finale-starburst-right"
        viewBox="0 0 96 96"
        width="88"
        height="88"
        fill="none"
      >
        <path
          d="M48 6L52 38L48 48L44 38Z M48 90L44 58L48 48L52 58Z M6 48L38 44L48 48L38 52Z M90 48L58 52L48 48L58 44Z"
          fill="currentColor"
          opacity="0.82"
        />
        <path
          d="M18 18L42 39L48 48L39 42Z M78 18L57 42L48 48L54 39Z M18 78L39 54L48 48L42 57Z M78 78L54 57L48 48L57 54Z"
          fill="currentColor"
          opacity="0.55"
        />
        <circle cx="48" cy="48" r="5" fill="#FFF3C8" opacity="0.9" />
        <circle cx="72" cy="14" r="2.2" fill="#FFF3C8" opacity="0.7" />
        <circle cx="20" cy="28" r="1.8" fill="currentColor" opacity="0.75" />
        <circle cx="81" cy="64" r="1.8" fill="currentColor" opacity="0.65" />
      </svg>
    </div>
  );
}
