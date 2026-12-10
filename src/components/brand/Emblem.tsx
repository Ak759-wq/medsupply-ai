/** Line-art emblem: an oval seal framing a sprig of medicinal leaves. */
export function Emblem({ size = 44, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size * 0.8}
      height={size}
      viewBox="0 0 40 50"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="20" cy="25" rx="18.5" ry="23.5" />
      <path d="M20 41V13" />
      <path d="M20 16c-2.5-2-2.5-5 0-7 2.5 2 2.5 5 0 7z" />
      <path d="M20 24c-1-4-4.5-6-8.5-5.5 0.5 4 4 6.5 8.5 5.5z" />
      <path d="M20 24c1-4 4.5-6 8.5-5.5-0.5 4-4 6.5-8.5 5.5z" />
      <path d="M20 32c-1-4-4.5-6-8.5-5.5 0.5 4 4 6.5 8.5 5.5z" />
      <path d="M20 32c1-4 4.5-6 8.5-5.5-0.5 4-4 6.5-8.5 5.5z" />
      <path d="M14 41h12" />
    </svg>
  );
}

/** Decorative painted forest and waterfall (generated for this project). Purely decorative: empty alt, aria-hidden. */
export function HeroArt({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/forest-waterfall.webp"
      alt=""
      aria-hidden="true"
      width={1600}
      height={678}
      decoding="async"
      fetchPriority="high"
      className={`hero-art block h-auto w-full select-none ${className}`}
    />
  );
}
