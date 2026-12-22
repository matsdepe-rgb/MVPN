export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="7" fill="#60CDFF" fillOpacity="0.14" />
      <rect x="0.75" y="0.75" width="26.5" height="26.5" rx="6.25" stroke="#60CDFF" strokeOpacity="0.38" strokeWidth="1.25" />
      <path
        d="M8.5 14.5C8.5 10.91 11.41 8 15 8C16.92 8 18.64 8.83 19.83 10.16"
        stroke="#60CDFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19.5 13.5C19.5 17.09 16.59 20 13 20C11.08 20 9.36 19.17 8.17 17.84"
        stroke="#F5F6F8"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="14" cy="14" r="2.2" fill="#60CDFF" />
    </svg>
  );
}
