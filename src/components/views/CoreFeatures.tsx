import Link from "next/link";

const FEATURES = [
  {
    name: "Stockout prediction",
    body: "Forecasts daily use per medicine and facility and predicts the day each one runs out.",
    cta: "Open stockout forecasts",
    href: "/stockouts",
    icon: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  },
  {
    name: "Expiry intelligence",
    body: "FEFO batch tracking flags stock that will expire before it can be used.",
    cta: "Open expiry risks",
    href: "/expiry",
    icon: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  },
  {
    name: "Redistribution with expiry + transport constraints",
    body: "Proposes facility-to-facility transfers that respect remaining shelf life, distance, transit time and cold chain.",
    cta: "Open transfer proposals",
    href: "/transfers",
    icon: "M4 8h13l-3-3M20 16H7l3 3",
  },
  {
    name: "Procurement with lead times",
    body: "Reorder points and order quantities that account for each supplier's lead time.",
    cta: "Open the order plan",
    href: "/procurement",
    icon: "M3 5h2l2 11h11l2-8H6M9 20h.01M17 20h.01",
  },
  {
    name: "AI explanations",
    body: "Every alert and proposal comes with a plain-language why, plus an AI brief and assistant.",
    cta: "Read an AI explanation",
    href: "/stockouts",
    icon: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  },
] as const;

export function CoreFeatures() {
  return (
    <section aria-labelledby="core-features" className="py-8">
      <p className="t-title text-accent">What it does</p>
      <h2 id="core-features" className="t-sm mt-2">
        Five core features
      </h2>
      <ul className="mt-6 grid grid-cols-1 gap-4 tab:grid-cols-2 desk:grid-cols-5">
        {FEATURES.map((f) => (
          <li key={f.name} className="card flex flex-col gap-3 p-5">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-accent"
            >
              <path d={f.icon} />
            </svg>
            <h3 className="font-[family-name:var(--font-serif)] text-[24px] font-semibold leading-tight text-ink">
              {f.name}
            </h3>
            <p className="text-base text-muted">{f.body}</p>
            <Link href={f.href} className="mt-auto text-accent underline underline-offset-4">
              {f.cta}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
