import { useId } from "react";

function useMedallionIds() {
  const uid = useId();
  return {
    goldId: `${uid}-gold`,
    bgId: `${uid}-bg`,
  };
}

/**
 * Engraved classic revolver inside an Art Nouveau brass sunburst medallion.
 */
export function RevolverIcon() {
  const { goldId, bgId } = useMedallionIds();
  return (
    <svg
      className="wrapup-award-icon"
      viewBox="0 0 112 112"
      width="104"
      height="104"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5DC96" />
          <stop offset="50%" stopColor="#C89B3C" />
          <stop offset="100%" stopColor="#8F6B20" />
        </linearGradient>
        <radialGradient id={bgId} cx="42%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#1A6B61" />
          <stop offset="65%" stopColor="#0F4C45" />
          <stop offset="100%" stopColor="#092E2A" />
        </radialGradient>
      </defs>

      <circle cx="56" cy="56" r="52" stroke={`url(#${goldId})`} strokeWidth="2" strokeDasharray="4 3" />
      <circle cx="56" cy="56" r="46" fill={`url(#${bgId})`} stroke={`url(#${goldId})`} strokeWidth="2.4" />
      <circle cx="56" cy="56" r="41" stroke={`url(#${goldId})`} strokeWidth="0.9" opacity="0.65" />

      {/* Speed rays behind barrel */}
      <path d="M76 41H91M79 47H93M75 53H87" stroke="#E6C26E" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />

      {/* Revolver silhouette angled slightly for dynamism */}
      <g transform="translate(0 4) rotate(-8 56 54)">
        {/* Barrel + underlug */}
        <path
          d="M52 40H86V47H52Z"
          fill="#F6EFE0"
          stroke={`url(#${goldId})`}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M55 47H76L74 51H55Z" fill="#DFD0AE" stroke="#8F6B20" strokeWidth="1.2" />
        {/* Front sight */}
        <path d="M82 40L85 35.5L86 40Z" fill={`url(#${goldId})`} />

        {/* Frame & hammer */}
        <path
          d="M36 42L31 35C30 34 32 32.5 34.5 34.5L40 40H55V55H43L37 52Z"
          fill="#E6C26E"
          stroke="#8F6B20"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />

        {/* Revolving cylinder */}
        <rect
          x="42"
          y="41.5"
          width="14"
          height="13.5"
          rx="2.2"
          fill="#FBF7EC"
          stroke={`url(#${goldId})`}
          strokeWidth="1.6"
        />
        <line x1="42" y1="46" x2="56" y2="46" stroke="#8F6B20" strokeWidth="1" opacity="0.8" />
        <line x1="42" y1="50.5" x2="56" y2="50.5" stroke="#8F6B20" strokeWidth="1" opacity="0.8" />

        {/* Trigger guard + trigger */}
        <path
          d="M44 55C44 63 53 63 53 55"
          stroke={`url(#${goldId})`}
          strokeWidth="1.8"
          fill="none"
        />
        <path d="M49 55C48 58 49.5 60 51 60" stroke="#F6EFE0" strokeWidth="1.5" strokeLinecap="round" />

        {/* Curved Art Nouveau grip */}
        <path
          d="M37 49C31 53 24 63 23 73C23 76 28 79 33 77C36 72 39 62 43 55Z"
          fill="#6E1D34"
          stroke={`url(#${goldId})`}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Brass inlay dot on grip */}
        <circle cx="31.5" cy="67" r="2.2" fill="#E6C26E" />
      </g>

      {/* Small ornamental diamond crown */}
      <path d="M56 6L60 11L56 16L52 11L56 6Z" fill="#E6C26E" stroke="#8F6B20" strokeWidth="0.9" />
    </svg>
  );
}

/**
 * Marksman rifle framed by brass crosshair filigree in an emerald medallion.
 */
export function RifleIcon() {
  const { goldId, bgId } = useMedallionIds();
  return (
    <svg
      className="wrapup-award-icon"
      viewBox="0 0 112 112"
      width="104"
      height="104"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5DC96" />
          <stop offset="50%" stopColor="#C89B3C" />
          <stop offset="100%" stopColor="#8F6B20" />
        </linearGradient>
        <radialGradient id={bgId} cx="42%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#1A6B61" />
          <stop offset="65%" stopColor="#0F4C45" />
          <stop offset="100%" stopColor="#092E2A" />
        </radialGradient>
      </defs>

      <circle cx="56" cy="56" r="52" stroke={`url(#${goldId})`} strokeWidth="2" strokeDasharray="3 4" />
      <circle cx="56" cy="56" r="46" fill={`url(#${bgId})`} stroke={`url(#${goldId})`} strokeWidth="2.4" />

      {/* Subtle brass crosshair reticle */}
      <circle cx="56" cy="56" r="30" stroke="#E6C26E" strokeWidth="1" opacity="0.45" />
      <line x1="56" y1="16" x2="56" y2="30" stroke="#E6C26E" strokeWidth="1.2" opacity="0.65" />
      <line x1="56" y1="82" x2="56" y2="96" stroke="#E6C26E" strokeWidth="1.2" opacity="0.65" />
      <line x1="16" y1="56" x2="30" y2="56" stroke="#E6C26E" strokeWidth="1.2" opacity="0.65" />
      <line x1="82" y1="56" x2="96" y2="56" stroke="#E6C26E" strokeWidth="1.2" opacity="0.65" />

      {/* Classic scoped marksman rifle rotated diagonally */}
      <g transform="rotate(-32 56 56)">
        {/* Stock */}
        <path
          d="M14 55L32 53L37 59L14 63C12 61 12 57 14 55Z"
          fill="#6E1D34"
          stroke={`url(#${goldId})`}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Wooden forend */}
        <path
          d="M36 53H67L64 58.5H36Z"
          fill="#9C6A2E"
          stroke={`url(#${goldId})`}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        {/* Receiver & bolt */}
        <rect x="33" y="51" width="18" height="5.5" rx="1.2" fill="#FBF7EC" stroke="#8F6B20" strokeWidth="1.2" />
        <line x1="41" y1="51" x2="41" y2="46.5" stroke="#FBF7EC" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="41" cy="46" r="1.8" fill="#E6C26E" />
        {/* Long barrel */}
        <rect x="51" y="51.2" width="46" height="3.2" rx="1" fill="#FBF7EC" stroke={`url(#${goldId})`} strokeWidth="1" />
        {/* Front sight blade */}
        <path d="M93.5 51.2L95.5 47.5L96.5 51.2Z" fill="#E6C26E" />
        {/* Scope + mounts */}
        <rect x="42" y="45.2" width="2.2" height="5.8" fill="#C89B3C" />
        <rect x="53" y="45.2" width="2.2" height="5.8" fill="#C89B3C" />
        <path
          d="M37 42H60L62.5 40.5V46.8L60 45.4H37L34.5 46.8V40.5L37 42Z"
          fill="#E6C26E"
          stroke="#8F6B20"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Trigger guard */}
        <path d="M35 56.5C35 61 42 61 42 56.5" stroke="#E6C26E" strokeWidth="1.4" fill="none" />
      </g>

      <path d="M56 6L60 11L56 16L52 11L56 6Z" fill="#E6C26E" stroke="#8F6B20" strokeWidth="0.9" />
    </svg>
  );
}

/**
 * Raised clenched fist emblem framed by Art Nouveau burgundy & gold laurels.
 */
export function ClenchedFistIcon() {
  const { goldId, bgId } = useMedallionIds();
  return (
    <svg
      className="wrapup-award-icon"
      viewBox="0 0 112 112"
      width="104"
      height="104"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5DC96" />
          <stop offset="50%" stopColor="#C89B3C" />
          <stop offset="100%" stopColor="#8F6B20" />
        </linearGradient>
        <radialGradient id={bgId} cx="46%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#94324E" />
          <stop offset="65%" stopColor="#6E1D34" />
          <stop offset="100%" stopColor="#46101F" />
        </radialGradient>
      </defs>

      <circle cx="56" cy="56" r="52" stroke={`url(#${goldId})`} strokeWidth="2" strokeDasharray="5 3" />
      <circle cx="56" cy="56" r="46" fill={`url(#${bgId})`} stroke={`url(#${goldId})`} strokeWidth="2.4" />
      <circle cx="56" cy="56" r="41" stroke={`url(#${goldId})`} strokeWidth="0.9" opacity="0.6" />

      {/* Left & right laurel sprigs */}
      <path d="M27 78C19 64 20 44 30 31" stroke="#E6C26E" strokeWidth="1.4" strokeLinecap="round" opacity="0.82" />
      <path d="M85 78C93 64 92 44 82 31" stroke="#E6C26E" strokeWidth="1.4" strokeLinecap="round" opacity="0.82" />
      <ellipse cx="22.5" cy="56" rx="4.5" ry="2.2" transform="rotate(-15 22.5 56)" fill="#E6C26E" opacity="0.8" />
      <ellipse cx="25" cy="43" rx="4.5" ry="2.2" transform="rotate(-35 25 43)" fill="#E6C26E" opacity="0.8" />
      <ellipse cx="89.5" cy="56" rx="4.5" ry="2.2" transform="rotate(15 89.5 56)" fill="#E6C26E" opacity="0.8" />
      <ellipse cx="87" cy="43" rx="4.5" ry="2.2" transform="rotate(35 87 43)" fill="#E6C26E" opacity="0.8" />

      {/* Clenched fist */}
      <g>
        {/* Forearm / wrist cuff */}
        <path
          d="M44 72H68L65 88C60 90 52 90 47 88Z"
          fill="#F6EFE0"
          stroke={`url(#${goldId})`}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <line x1="46" y1="81" x2="66" y2="81" stroke="#C89B3C" strokeWidth="1.6" />

        {/* Palm base */}
        <path
          d="M36 53C36 45 40 37 48 37H68C74 37 77 42 77 49V61C77 68 72 73 65 73H47C40 73 36 68 36 60Z"
          fill="#FBF7EC"
          stroke={`url(#${goldId})`}
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Four curled fingers */}
        <rect x="40" y="34" width="9" height="19" rx="4.5" fill="#FBF7EC" stroke="#8F6B20" strokeWidth="1.6" />
        <rect x="49" y="31" width="9" height="22" rx="4.5" fill="#FBF7EC" stroke="#8F6B20" strokeWidth="1.6" />
        <rect x="58" y="32" width="9" height="21" rx="4.5" fill="#FBF7EC" stroke="#8F6B20" strokeWidth="1.6" />
        <rect x="67" y="36" width="8.5" height="17" rx="4.2" fill="#FBF7EC" stroke="#8F6B20" strokeWidth="1.6" />

        {/* Wrapped thumb */}
        <path
          d="M39 51C39 47.5 42.5 45.5 46.5 45.5H59C62.5 45.5 65 48.2 65 51.5C65 54.8 62.5 57.5 59 57.5H45C41.5 57.5 39 54.8 39 51Z"
          fill="#EFE0B8"
          stroke="#8F6B20"
          strokeWidth="1.6"
        />
      </g>

      <path d="M56 6L60 11L56 16L52 11L56 6Z" fill="#E6C26E" stroke="#8F6B20" strokeWidth="0.9" />
    </svg>
  );
}

/**
 * Stylized Art Nouveau Stormtrooper helmet medallion.
 */
export function StormtrooperIcon() {
  const { goldId, bgId } = useMedallionIds();
  return (
    <svg
      className="wrapup-award-icon"
      viewBox="0 0 112 112"
      width="104"
      height="104"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={goldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5DC96" />
          <stop offset="50%" stopColor="#C89B3C" />
          <stop offset="100%" stopColor="#8F6B20" />
        </linearGradient>
        <radialGradient id={bgId} cx="50%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#264D4A" />
          <stop offset="65%" stopColor="#143230" />
          <stop offset="100%" stopColor="#091B19" />
        </radialGradient>
      </defs>

      <circle cx="56" cy="56" r="52" stroke={`url(#${goldId})`} strokeWidth="2" strokeDasharray="3 3" />
      <circle cx="56" cy="56" r="46" fill={`url(#${bgId})`} stroke={`url(#${goldId})`} strokeWidth="2.4" />

      {/* Outer helmet shell */}
      <path
        d="M56 22C38 22 28 34 28 50C28 56 25 62 24 69C23.5 73 27 79 34 81C39 82.5 43 83 45 77L47 73H65L67 77C69 83 73 82.5 78 81C85 79 88.5 73 88 69C87 62 84 56 84 50C84 34 74 22 56 22Z"
        fill="#FBF7EC"
        stroke={`url(#${goldId})`}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Brow band */}
      <path
        d="M30 43.5C39 40 73 40 82 43.5V47.5C73 44 39 44 30 47.5Z"
        fill="#1E2424"
      />

      {/* Subtle forehead shading arcs */}
      <path d="M40 31C46 27 66 27 72 31" stroke="#DFD0AE" strokeWidth="1.8" strokeLinecap="round" />

      {/* Eye lenses */}
      <path
        d="M34 50C39 47.5 48 48 52 51.5C50 56 43 58 37 56.5C34.5 55.8 33.5 53 34 50Z"
        fill="#121A19"
        stroke="#8F6B20"
        strokeWidth="1"
      />
      <path
        d="M78 50C73 47.5 64 48 60 51.5C62 56 69 58 75 56.5C77.5 55.8 78.5 53 78 50Z"
        fill="#121A19"
        stroke="#8F6B20"
        strokeWidth="1"
      />

      {/* Nose bridge ridge */}
      <path d="M56 47L53 56H59L56 47Z" fill="#DFD0AE" />

      {/* Cheek vents */}
      <path d="M31 61L39 63M31.5 65L38 66.5" stroke="#5C4A3F" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M81 61L73 63M80.5 65L74 66.5" stroke="#5C4A3F" strokeWidth="1.4" strokeLinecap="round" />

      {/* Frown / respirator grille */}
      <path
        d="M42 66.5C47 61 65 61 70 66.5L68 70C64 66.5 48 66.5 44 70Z"
        fill="#1B2322"
      />
      <line x1="48" y1="64.5" x2="48" y2="68" stroke="#FBF7EC" strokeWidth="1" />
      <line x1="53" y1="63.3" x2="53" y2="67" stroke="#FBF7EC" strokeWidth="1" />
      <line x1="59" y1="63.3" x2="59" y2="67" stroke="#FBF7EC" strokeWidth="1" />
      <line x1="64" y1="64.5" x2="64" y2="68" stroke="#FBF7EC" strokeWidth="1" />

      {/* Chin vocoder / breather */}
      <rect x="49" y="72.5" width="14" height="7" rx="3" fill="#1B2322" stroke="#8F6B20" strokeWidth="1" />
      <circle cx="34" cy="74" r="3.4" fill="#1B2322" stroke="#C89B3C" strokeWidth="1.1" />
      <circle cx="78" cy="74" r="3.4" fill="#1B2322" stroke="#C89B3C" strokeWidth="1.1" />

      {/* Subtle brass ear cap details */}
      <rect x="25.5" y="49" width="2.8" height="10" rx="1.4" fill="#C89B3C" />
      <rect x="83.7" y="49" width="2.8" height="10" rx="1.4" fill="#C89B3C" />

      <path d="M56 6L60 11L56 16L52 11L56 6Z" fill="#E6C26E" stroke="#8F6B20" strokeWidth="0.9" />
    </svg>
  );
}
