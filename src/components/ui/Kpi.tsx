export function Kpi({
  label,
  value,
  hint,
  tone = "ink",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "ink" | "red" | "blue";
}) {
  const color = tone === "red" ? "text-red" : tone === "blue" ? "text-accent" : "text-ink";
  return (
    <div className="card flex flex-col gap-2 p-4 tab:p-6">
      <dt className="t-label text-muted">{label}</dt>
      <dd className={`text-[32px] font-semibold leading-tight tracking-tight tab:text-[40px] ${color}`}>
        <span className="tabular-nums">{value}</span>
      </dd>
      {hint ? <dd className="text-base text-muted">{hint}</dd> : null}
    </div>
  );
}
