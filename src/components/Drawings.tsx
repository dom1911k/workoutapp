/**
 * The drawings on the big green card, one per kind of card (docs/redesign.html). Their colours are
 * fixed: they sit on the same green in light and dark. Decoration only, so screen readers skip them.
 */

/** The scale: weigh-in. */
export const Scale = () => (
  <svg aria-hidden width="112" height="100" viewBox="0 0 112 100" className="block shrink-0">
    <rect x="8" y="4" width="96" height="92" rx="26" fill="#F6EBD8" />
    <path d="M32 46a24 24 0 0 1 48 0z" fill="#17392E" stroke="#17392E" strokeWidth="4" strokeLinejoin="round" />
    <path d="M39 40l4 2M45 31l3 4M56 27v5M73 40l-4 2" fill="none" stroke="#F6EBD8" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M56 45L65 32" fill="none" stroke="#FFB184" strokeWidth="4.5" strokeLinecap="round" />
    <rect x="25" y="58" width="25" height="28" rx="12.5" fill="#E4D3B6" />
    <rect x="62" y="58" width="25" height="28" rx="12.5" fill="#E4D3B6" />
  </svg>
);

/** A bowl of oats: a usual meal with oats. */
export const Breakfast = () => (
  <svg aria-hidden width="116" height="104" viewBox="0 0 116 104" className="block shrink-0">
    <path d="M88 40L109 9" fill="none" stroke="#FFB184" strokeWidth="7" strokeLinecap="round" />
    <path d="M14 50C20 27 38 19 57 19S95 27 101 50Z" fill="#E3BC80" />
    <path d="M29 50C30 35 44 28 56 31C70 27 83 36 84 50Z" fill="#FFFDF7" />
    <circle cx="45" cy="41" r="7" fill="#8A3A58" />
    <circle cx="60" cy="33" r="7" fill="#4D4B8C" />
    <circle cx="73" cy="43" r="7" fill="#8A3A58" />
    <circle cx="58" cy="47" r="5.5" fill="#4D4B8C" />
    <circle cx="43" cy="39" r="1.8" fill="#E9BCCB" />
    <circle cx="58" cy="31" r="1.8" fill="#C9C8EC" />
    <circle cx="71" cy="41" r="1.8" fill="#E9BCCB" />
    <path d="M8 52H107C107 80 85 96 57.5 96S8 80 8 52Z" fill="#F6EBD8" />
    <rect x="4" y="47" width="107" height="9" rx="4.5" fill="#FFFDF7" />
    <rect x="38" y="93" width="39" height="8" rx="4" fill="#E4D3B6" />
  </svg>
);

/** A bowl of rice: a planned dinner. */
export const Dinner = () => (
  <svg aria-hidden width="116" height="104" viewBox="0 0 116 104" className="block shrink-0">
    <path d="M80 38L106 6M90 40L114 13" fill="none" stroke="#E4D3B6" strokeWidth="4" strokeLinecap="round" />
    <path d="M14 50C18 26 40 20 57 21S97 28 101 50Z" fill="#FFFDF7" />
    <path d="M57 35q9 -7 17 0M66 44q9 -7 18 0M50 45q7 -6 13 0M76 33q7 -3 12 4" fill="none" stroke="#8F4526" strokeWidth="7" strokeLinecap="round" />
    <path d="M62 30q7 -5 13 -1" fill="none" stroke="#B9643C" strokeWidth="6" strokeLinecap="round" />
    <path d="M54 28l5 3M72 41l5 -3M85 46l4 -3M47 38l4 2" fill="none" stroke="#7FC193" strokeWidth="4" strokeLinecap="round" />
    <path d="M8 52H107C107 80 85 96 57.5 96S8 80 8 52Z" fill="#E98B5C" />
    <rect x="4" y="47" width="107" height="9" rx="4.5" fill="#FFB184" />
    <rect x="38" y="93" width="39" height="8" rx="4" fill="#C96F43" />
  </svg>
);

/** An empty plate: any other meal. */
export const Plate = () => (
  <svg aria-hidden width="124" height="100" viewBox="0 0 124 100" className="block shrink-0">
    <circle cx="62" cy="50" r="42" fill="#F6EBD8" />
    <circle cx="62" cy="50" r="28" fill="#FFFDF7" stroke="#E4D3B6" strokeWidth="2.5" strokeDasharray="1 8" strokeLinecap="round" />
    <path d="M10 18v64M4 18v14q0 6 6 6t6 -6v-14" fill="none" stroke="#FFB184" strokeWidth="4" strokeLinecap="round" />
    <path d="M114 82V18q8 8 7 32h-7" fill="none" stroke="#FFB184" strokeWidth="4" strokeLinecap="round" />
  </svg>
);

/** My rack with the bar in it: a workout. */
export const RackArt = () => (
  <svg aria-hidden width="132" height="104" viewBox="0 0 132 104" className="block shrink-0">
    <rect x="28" y="6" width="76" height="8" rx="4" fill="#E4D3B6" />
    <rect x="32" y="6" width="9" height="92" rx="4.5" fill="#F6EBD8" />
    <rect x="91" y="6" width="9" height="92" rx="4.5" fill="#F6EBD8" />
    <rect x="22" y="94" width="29" height="8" rx="4" fill="#E4D3B6" />
    <rect x="81" y="94" width="29" height="8" rx="4" fill="#E4D3B6" />
    <rect x="0" y="46" width="132" height="6" rx="3" fill="#C6D4CB" />
    <rect x="19" y="20" width="9" height="58" rx="4.5" fill="#F0C23C" />
    <rect x="10" y="29" width="7" height="40" rx="3.5" fill="#E0483F" />
    <rect x="3" y="35" width="5" height="28" rx="2.5" fill="#5C8BF0" />
    <rect x="104" y="20" width="9" height="58" rx="4.5" fill="#F0C23C" />
    <rect x="115" y="29" width="7" height="40" rx="3.5" fill="#E0483F" />
    <rect x="124" y="35" width="5" height="28" rx="2.5" fill="#5C8BF0" />
    <rect x="30" y="52" width="13" height="5" rx="2.5" fill="#FFB184" />
    <rect x="89" y="52" width="13" height="5" rx="2.5" fill="#FFB184" />
  </svg>
);

/** The rack at night: nothing left to do today. */
export const Night = () => (
  <svg aria-hidden viewBox="0 0 372 176" className="block w-full">
    <path d="M268 14a36 36 0 1 0 35 48a29 29 0 0 1 -35 -48Z" fill="#FFB184" />
    <circle cx="40" cy="40" r="2.5" fill="#F6EBD8" />
    <circle cx="118" cy="14" r="2" fill="#F6EBD8" />
    <circle cx="196" cy="40" r="2.5" fill="#F6EBD8" />
    <circle cx="334" cy="20" r="2" fill="#F6EBD8" />
    <circle cx="228" cy="74" r="2" fill="#F6EBD8" />
    <path d="M0 128C52 84 104 88 160 116S292 100 372 78V176H0Z" fill="var(--color-hero-fill)" />
    <g transform="translate(62 62) scale(0.7)">
    <rect x="28" y="6" width="76" height="8" rx="4" fill="#E4D3B6" />
    <rect x="32" y="6" width="9" height="112" rx="4.5" fill="#F6EBD8" />
    <rect x="91" y="6" width="9" height="112" rx="4.5" fill="#F6EBD8" />
    <rect x="0" y="46" width="132" height="6" rx="3" fill="#C6D4CB" />
    <rect x="19" y="20" width="9" height="58" rx="4.5" fill="#F0C23C" />
    <rect x="10" y="29" width="7" height="40" rx="3.5" fill="#E0483F" />
    <rect x="3" y="35" width="5" height="28" rx="2.5" fill="#5C8BF0" />
    <rect x="104" y="20" width="9" height="58" rx="4.5" fill="#F0C23C" />
    <rect x="115" y="29" width="7" height="40" rx="3.5" fill="#E0483F" />
    <rect x="124" y="35" width="5" height="28" rx="2.5" fill="#5C8BF0" />
    </g>
    <path d="M0 152C66 124 142 132 206 146S320 134 372 122V176H0Z" fill="var(--color-hero-line)" />
  </svg>
);
