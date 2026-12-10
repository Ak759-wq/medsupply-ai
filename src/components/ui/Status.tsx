import type { RiskLevel } from "@/lib/engine/inventory";
import type { ProcurementUrgency } from "@/lib/engine/procurement";

type Tone = "red" | "ochre" | "green" | "blue" | "ink" | "muted";

const TONE: Record<Tone, string> = {
  red: "text-red bg-red-wash border-red",
  ochre: "text-ochre bg-ochre-wash border-ochre",
  green: "text-green bg-green-wash border-green",
  blue: "text-blue bg-blue-wash border-blue",
  ink: "text-ink bg-paper border-ink",
  muted: "text-muted bg-wash border-line",
};

/** Shape icons so status never relies on colour alone. */
export function StatusIcon({
  shape,
  className = "",
}: {
  shape: "octagon" | "triangle" | "circle" | "check" | "clock";
  className?: string;
}) {
  const common = {
    width: 16,
    height: 16,
    viewBox: "0 0 16 16",
    "aria-hidden": true,
    focusable: false,
    className,
  } as const;
  switch (shape) {
    case "octagon":
      return (
        <svg {...common}>
          <path d="M5 1h6l4 4v6l-4 4H5l-4-4V5z" fill="currentColor" />
          <path d="M8 4v5M8 11v1.5" stroke="#F6F5F1" strokeWidth="2" />
        </svg>
      );
    case "triangle":
      return (
        <svg {...common}>
          <path d="M8 1l7 14H1z" fill="currentColor" />
          <path d="M8 6v4M8 11.5V13" stroke="#F6F5F1" strokeWidth="1.8" />
        </svg>
      );
    case "circle":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M8 1.5a6.5 6.5 0 010 13z" fill="currentColor" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M8 4v4l3 2" stroke="currentColor" strokeWidth="2" fill="none" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M2 8.5l4 4 8-9" stroke="currentColor" strokeWidth="2.4" fill="none" />
        </svg>
      );
  }
}

export function Pill({
  tone,
  icon,
  children,
}: {
  tone: Tone;
  icon: Parameters<typeof StatusIcon>[0]["shape"];
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2 py-0.5 text-base font-medium ${TONE[tone]}`}
    >
      <StatusIcon shape={icon} />
      {children}
    </span>
  );
}

const RISK: Record<
  RiskLevel,
  { tone: Tone; icon: Parameters<typeof StatusIcon>[0]["shape"]; label: string }
> = {
  critical: { tone: "red", icon: "octagon", label: "Critical" },
  high: { tone: "ochre", icon: "triangle", label: "High" },
  medium: { tone: "blue", icon: "circle", label: "Medium" },
  low: { tone: "green", icon: "check", label: "Low" },
};

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const r = RISK[risk];
  return (
    <Pill tone={r.tone} icon={r.icon}>
      {r.label}
    </Pill>
  );
}

const URGENCY: Record<
  ProcurementUrgency,
  { tone: Tone; icon: Parameters<typeof StatusIcon>[0]["shape"]; label: string }
> = {
  emergency: { tone: "red", icon: "octagon", label: "Emergency indent" },
  "order-now": { tone: "ochre", icon: "triangle", label: "Order now" },
  planned: { tone: "blue", icon: "clock", label: "Planned" },
  none: { tone: "green", icon: "check", label: "Covered" },
};

export function UrgencyBadge({ urgency }: { urgency: ProcurementUrgency }) {
  const u = URGENCY[urgency];
  return (
    <Pill tone={u.tone} icon={u.icon}>
      {u.label}
    </Pill>
  );
}
