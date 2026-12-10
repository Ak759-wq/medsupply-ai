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
  const color = tone === "red" ? "text-red" : tone === "blue" ? "text-blue" : "text-ink";
  return (
    <div className="card flex flex-col gap-2 p-4 tab:p-6">
      <dt className="t-label text-muted">{label}</dt>
      <dd className={`t-sm ${color}`}>
        <span className="font-mono font-medium tracking-tight">{value}</span>
      </dd>
      {hint ? <dd className="text-base text-muted">{hint}</dd> : null}
    </div>
  );
}
