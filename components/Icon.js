/* Uniform 1.5-stroke line icons + monochrome brand marks. */

const stroke = {
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export function ArrowRight() {
  return (
    <svg {...stroke}>
      <path d="M3 8h10M9.25 4.25L13 8l-3.75 3.75" />
    </svg>
  );
}

export function ArrowNE() {
  return (
    <svg {...stroke}>
      <path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" />
    </svg>
  );
}

export function ChevronUp() {
  return (
    <svg className="mobile-nav-chevron" {...stroke}>
      <path d="M4 10l4-4 4 4" />
    </svg>
  );
}

export function SkipIcon() {
  return (
    <svg {...stroke}>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M4.2 11.8L11.8 4.2" />
    </svg>
  );
}

export function ShuffleIcon() {
  return (
    <svg {...stroke}>
      <path d="M2 5h2.5l6.5 6H14M11.5 3L14 5.5 11.5 8M2 11h2.5l1.8-1.7M9.7 6.7L11 5.5H14M11.5 8.5L14 11l-2.5 2.5" />
    </svg>
  );
}

export function SwatchFanIcon() {
  return (
    <svg
      className="picker-trigger-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 17a4 4 0 0 1-8 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2Z" />
      <path d="M16.7 13H19a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H7" />
      <path d="M11 8l2.3-2.3a2.4 2.4 0 0 1 3.4 0l2.6 2.6a2.4 2.4 0 0 1 0 3.4L11 20" />
      <circle cx="7" cy="17" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.17 1.18.92-.26 1.91-.38 2.89-.39.98.01 1.97.13 2.89.39 2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.8.55C20.21 21.39 23.5 17.08 23.5 12 23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

export function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z" />
    </svg>
  );
}

export function MathematicallyAliveMark() {
  return (
    <svg viewBox="16 32 108 76" fill="none" aria-hidden="true">
      <g transform="rotate(-30 70 70)">
        <path className="ma-ball" fill="#f4f7fa" d="M8 70 Q70 2 132 70 Q70 138 8 70 Z" />
        <path className="ma-line" stroke="#14213D" d="M22 54 Q24 70 22 86 M118 54 Q116 70 118 86" fill="none" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
        <path className="ma-line" stroke="#14213D" d="M34 70 H54 L60 57 L68 86 L76 48 L83 70 H106" fill="none" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path className="ma-line" stroke="#14213D" d="M40 63 V77 M47 63 V77 M90 63 V77 M98 63 V77" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/* Recamán's sequence mark: an "R" from a number line and two semicircle jumps. */
export function RecamansMark() {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g transform="translate(-3 0)" strokeLinecap="round">
        <path className="rc-line" stroke="#717a88" strokeWidth="2.7" d="M12 24H42" />
        <path className="rc-stem" stroke="#1a2029" strokeWidth="6" d="M12 17V32" />
        <path className="rc-arc" stroke="#243b6b" strokeWidth="6" d="M12 24A7 7 0 0 1 26 24" />
        <path className="rc-arc" stroke="#243b6b" strokeWidth="6" d="M26 24A8 8 0 0 0 42 24" />
      </g>
    </svg>
  );
}
