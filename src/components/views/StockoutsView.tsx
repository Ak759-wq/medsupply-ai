"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { BriefCard } from "@/components/assistant/BriefCard";
import { useApp } from "@/components/state/AppState";
import { PageHeader, Section } from "@/components/ui/PageHeader";
import { nextSort, SortHeader, type SortDir } from "@/components/ui/SortHeader";
import { RiskBadge } from "@/components/ui/Status";
import { RISK_ORDER, type RiskLevel } from "@/lib/engine/inventory";
import type { ItemAnalysis } from "@/lib/engine/item";
import { formatDate, formatInt, round } from "@/lib/engine/util";

const ForecastChart = dynamic(() => import("@/components/charts/ForecastChart"), {
  ssr: false,
  loading: () => <p className="card p-4">Loading forecast chart…</p>,
});

type Key = "risk" | "medicine" | "facility" | "cover" | "stockout" | "daily";

export function StockoutsView() {
  const { view, dataset, facility, medicine, persona } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const [riskFilter, setRiskFilter] = useState<"all" | "atrisk" | RiskLevel>("atrisk");
  const [medFilter, setMedFilter] = useState("all");
  const [facFilter, setFacFilter] = useState("all");
  const [sort, setSort] = useState<{ key: Key; dir: SortDir }>({ key: "risk", dir: "ascending" });
  const ids = { risk: useId(), med: useId(), fac: useId() };

  const rows = useMemo(() => {
    const filtered = view.items.filter(
      (i) =>
        (riskFilter === "all" || (riskFilter === "atrisk" ? i.risk !== "low" : i.risk === riskFilter)) &&
        (medFilter === "all" || i.medicineId === medFilter) &&
        (facFilter === "all" || i.facilityId === facFilter),
    );
    const val = (i: ItemAnalysis): number | string => {
      switch (sort.key) {
        case "risk":
          return RISK_ORDER[i.risk] * 1000 + (i.stockoutDay ?? 999);
        case "medicine":
          return medicine(i.medicineId)?.name ?? "";
        case "facility":
          return facility(i.facilityId)?.name ?? "";
        case "cover":
          return i.daysOfCover ?? 9999;
        case "stockout":
          return i.stockoutDay ?? 9999;
        default:
          return i.meanDaily;
      }
    };
    return [...filtered].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.dir === "ascending" ? c : -c;
    });
  }, [view.items, riskFilter, medFilter, facFilter, sort, medicine, facility]);

  const selectedKey = params.get("item") ?? rows[0]?.key ?? null;
  const selected = view.items.find((i) => i.key === selectedKey) ?? rows[0] ?? null;
  const insight = selected
    ? view.insights.find((x) => x.facilityId === selected.facilityId && x.medicineId === selected.medicineId)
    : undefined;
  const series = selected
    ? dataset.consumption.find(
        (c) => c.facilityId === selected.facilityId && c.medicineId === selected.medicineId,
      )
    : undefined;
  const onSort = (k: Key) => setSort((s) => nextSort(s, k));

  const select = (key: string) => {
    router.replace(`/stockouts?item=${encodeURIComponent(key)}`, { scroll: false });
    requestAnimationFrame(() => document.getElementById("detail")?.focus());
  };

  return (
    <>
      <PageHeader kicker="Predictive stockout intelligence" title="Stockouts">
        Each medicine is forecast with Holt&apos;s damped-trend smoothing and weekday seasonality, then stock
        is simulated day by day (first-expiry-first-out, pending deliveries included) to find the first day
        demand can&apos;t be met.
      </PageHeader>

      <form
        className="flex flex-wrap items-end gap-4"
        aria-label="Filter stockout table"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="flex flex-col">
          <label htmlFor={ids.risk} className="t-label">
            Risk
          </label>
          <select
            id={ids.risk}
            className="field"
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as typeof riskFilter)}
          >
            <option value="atrisk">Medium and above</option>
            <option value="all">All items</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
        <div className="flex flex-col">
          <label htmlFor={ids.med} className="t-label">
            Medicine
          </label>
          <select
            id={ids.med}
            className="field"
            value={medFilter}
            onChange={(e) => setMedFilter(e.target.value)}
          >
            <option value="all">All medicines</option>
            {dataset.medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        {persona.role === "district" ? (
          <div className="flex flex-col">
            <label htmlFor={ids.fac} className="t-label">
              Facility
            </label>
            <select
              id={ids.fac}
              className="field"
              value={facFilter}
              onChange={(e) => setFacFilter(e.target.value)}
            >
              <option value="all">All facilities</option>
              {dataset.facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <p className="pb-3 text-base text-muted" aria-live="polite">
          {rows.length} item{rows.length === 1 ? "" : "s"} shown
        </p>
      </form>

      <div
        className="table-wrap card mt-6"
        tabIndex={0}
        role="region"
        aria-label="Stockout risk table, scrolls horizontally"
      >
        <table className="table">
          <caption className="sr-only">
            Stockout risk by medicine and facility. Use the View buttons to open the forecast.
          </caption>
          <thead>
            <tr>
              <SortHeader label="Risk" column="risk" sortKey={sort.key} dir={sort.dir} onSort={onSort} />
              <SortHeader
                label="Medicine"
                column="medicine"
                sortKey={sort.key}
                dir={sort.dir}
                onSort={onSort}
              />
              <SortHeader
                label="Facility"
                column="facility"
                sortKey={sort.key}
                dir={sort.dir}
                onSort={onSort}
              />
              <th scope="col">On hand</th>
              <SortHeader label="Use/day" column="daily" sortKey={sort.key} dir={sort.dir} onSort={onSort} />
              <SortHeader
                label="Cover (days)"
                column="cover"
                sortKey={sort.key}
                dir={sort.dir}
                onSort={onSort}
              />
              <SortHeader
                label="Stockout"
                column="stockout"
                sortKey={sort.key}
                dir={sort.dir}
                onSort={onSort}
              />
              <th scope="col">Lead time</th>
              <th scope="col">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => {
              const m = medicine(i.medicineId);
              const sel = selected?.key === i.key;
              return (
                <tr key={i.key} data-selected={sel}>
                  <td>
                    <RiskBadge risk={i.risk} />
                  </td>
                  <th scope="row" className="font-medium">
                    {m?.name}
                    <span className="block text-base font-normal text-muted">{m?.strength}</span>
                  </th>
                  <td>{facility(i.facilityId)?.name}</td>
                  <td className="t-code">{formatInt(i.onHand)}</td>
                  <td className="t-code">
                    {round(i.meanDaily, 1)}
                    {Math.abs(i.forecast.trendPct30d) >= 5 ? (
                      <span className="block text-muted">
                        {i.forecast.trendPct30d > 0 ? "▲" : "▼"} {Math.abs(round(i.forecast.trendPct30d))}%/mo
                      </span>
                    ) : null}
                  </td>
                  <td className="t-code">
                    {i.daysOfCover === null
                      ? "—"
                      : i.daysOfCover >= view.scenario.horizonDays
                        ? `${view.scenario.horizonDays}+`
                        : i.daysOfCover}
                  </td>
                  <td className="t-code whitespace-nowrap">
                    {i.stockoutDate ? formatDate(i.stockoutDate) : "None in horizon"}
                  </td>
                  <td className="t-code">{i.leadTimeDays} d</td>
                  <td>
                    <button
                      type="button"
                      className="btn-secondary min-h-10 whitespace-nowrap px-3"
                      aria-pressed={sel}
                      onClick={() => select(i.key)}
                    >
                      View
                      <span className="sr-only">
                        {" "}
                        forecast for {m?.name} at {facility(i.facilityId)?.name}
                      </span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div id="detail" tabIndex={-1} className="outline-none">
          <Section
            title={`${medicine(selected.medicineId)?.name} at ${facility(selected.facilityId)?.name}`}
            id="detail-h"
          >
            <div className="grid grid-cols-1 gap-6 desk:grid-cols-[3fr_2fr]">
              <ForecastChart
                item={selected}
                history={series?.daily ?? []}
                historyStart={series?.startDate ?? dataset.asOfDate}
                asOfDate={dataset.asOfDate}
                title={`Daily use and forecast: ${medicine(selected.medicineId)?.name} at ${facility(selected.facilityId)?.name}`}
                unit={medicine(selected.medicineId)?.unit ?? "unit"}
              />
              <div className="flex flex-col gap-4">
                <div className="card flex flex-col gap-2 p-4">
                  <div className="flex items-center gap-2">
                    <RiskBadge risk={selected.risk} />
                    <span className="t-code">SL {Math.round(selected.serviceLevel * 100)}%</span>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-base">
                    <dt className="text-muted">Safety stock</dt>
                    <dd className="t-code">{formatInt(selected.safetyStock)}</dd>
                    <dt className="text-muted">Reorder point</dt>
                    <dd className="t-code">{formatInt(selected.reorderPoint)}</dd>
                    <dt className="text-muted">Pending supply</dt>
                    <dd className="t-code">
                      {formatInt(selected.incomingQty)}
                      {selected.nextIncomingDate ? ` · ${formatDate(selected.nextIncomingDate)}` : ""}
                    </dd>
                    <dt className="text-muted">Will expire unused</dt>
                    <dd className="t-code">{formatInt(selected.expiryAtRisk)}</dd>
                  </dl>
                  {insight ? (
                    <>
                      <h3 className="t-label mt-2">Why</h3>
                      <ul className="list-disc pl-6 text-base">
                        {insight.why.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                      <p>
                        <span className="font-medium">Recommended:</span> {insight.action}
                      </p>
                      <p className="text-muted">{insight.impact}</p>
                    </>
                  ) : (
                    <p>Covered for the planning window — no action needed.</p>
                  )}
                </div>
                <BriefCard
                  key={selected.key}
                  focus={{ facilityId: selected.facilityId, medicineId: selected.medicineId }}
                  label="Explain with AI"
                />
              </div>
            </div>
          </Section>
        </div>
      ) : null}
    </>
  );
}
