export function Logo() {
  return (
    <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="6" className="fill-primary" />
      <path
        d="M9 10h3c5 0 3 12 8 12h3M9 22h3c1.6 0 2.5-1.2 3-2.8"
        fill="none"
        stroke="#ffd9b8"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="8" cy="10" r="3" fill="#fff" />
      <circle cx="8" cy="22" r="3" fill="#ffd9b8" />
      <circle cx="24" cy="22" r="3.6" fill="#fff" />
    </svg>
  );
}
