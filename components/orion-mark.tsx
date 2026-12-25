"use client";

export default function OrionMark({ className }: { className?: string }) {
  const id = `orion-${(className || "mark").replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const sea = `${id}-sea`;
  const limb = `${id}-limb`;
  const ring = `${id}-ring`;
  const moon = `${id}-moon`;
  const halo = `${id}-halo`;
  const disc = `${id}-disc`;
  const front = `${id}-front`;
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id={sea} cx="32%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#7fd8ff" />
          <stop offset="28%" stopColor="#1f8fd4" />
          <stop offset="62%" stopColor="#0c4f92" />
          <stop offset="100%" stopColor="#062046" />
        </radialGradient>
        <radialGradient id={limb} cx="50%" cy="50%" r="50%">
          <stop offset="78%" stopColor="#7ef0ff" stopOpacity="0" />
          <stop offset="92%" stopColor="#baf6ff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#e9fdff" />
        </radialGradient>
        <linearGradient id={ring} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#7adfff" />
          <stop offset="46%" stopColor="#e9fdff" />
          <stop offset="100%" stopColor="#2ec8ff" />
        </linearGradient>
        <radialGradient id={moon} cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#f4fbff" />
          <stop offset="55%" stopColor="#9eb6c6" />
          <stop offset="100%" stopColor="#4d6474" />
        </radialGradient>
        <filter id={halo} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="0.9" />
        </filter>
        <clipPath id={disc}>
          <circle cx="29" cy="34" r="15.2" />
        </clipPath>
        <clipPath id={front}>
          <rect x="-30" y="0.4" width="60" height="16" />
        </clipPath>
      </defs>
      <g fill="#eaf8ff">
        <circle cx="8" cy="12" r="0.7" />
        <circle cx="16" cy="54" r="0.45" />
        <circle cx="57" cy="50" r="0.55" />
        <circle cx="54" cy="8" r="0.4" />
        <path d="M12 18 l1.1 0 M12.55 17.45 l0 1.1" stroke="#eaf8ff" strokeWidth="0.45" />
      </g>
      <g filter={`url(#${halo})`} opacity="0.8">
        <g transform="translate(29 35) rotate(-16)">
          <ellipse rx="25" ry="8.4" fill="none" stroke="#3ecfff" strokeWidth="3.6" />
        </g>
        <circle cx="29" cy="34" r="16.1" fill="#1478c4" />
      </g>
      <g transform="translate(29 35) rotate(-16)">
        <ellipse rx="25" ry="8.4" fill="none" stroke={`url(#${ring})`} strokeWidth="1.7" />
      </g>
      <g clipPath={`url(#${disc})`}>
        <circle cx="29" cy="34" r="15.2" fill={`url(#${sea})`} />
        <path d="M14 29 C 20 25 26 33 33 28 S 44 24 46 29" fill="none" stroke="#e7f8ff" strokeWidth="1.35" strokeLinecap="round" />
        <path d="M13 35 C 21 31 25 39 33 34 S 43 37 47 33" fill="none" stroke="#b7ecff" strokeWidth="1.05" strokeLinecap="round" opacity="0.9" />
        <path d="M16 41 C 24 37 31 44 40 39" fill="none" stroke="#f4fdff" strokeWidth="0.9" strokeLinecap="round" opacity="0.75" />
        <path d="M22 31 c 2.2 1.4 2.4 4.2 0.2 5.4 c -2.6 1.4 -4.6 -1.2 -2.6 -3.4" fill="none" stroke="#ffffff" strokeWidth="0.85" strokeLinecap="round" />
        <circle cx="36.5" cy="37.5" r="11" fill="#041428" opacity="0.28" />
      </g>
      <circle cx="29" cy="34" r="15.2" fill={`url(#${limb})`} />
      <ellipse cx="23.2" cy="28.4" rx="4.2" ry="2.3" fill="#ffffff" opacity="0.85" />
      <g transform="translate(29 35) rotate(-16)" clipPath={`url(#${front})`}>
        <ellipse rx="25" ry="8.4" fill="none" stroke="#f5fdff" strokeWidth="2.15" />
      </g>
      <g>
        <circle cx="49.5" cy="15.5" r="3.7" fill={`url(#${moon})`} />
        <circle cx="50.6" cy="14.6" r="0.7" fill="#6e8796" opacity="0.55" />
        <circle cx="48.4" cy="16.6" r="0.45" fill="#d5e4ee" opacity="0.7" />
      </g>
    </svg>
  );
}
