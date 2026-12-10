"use client";

import { useId, useMemo } from "react";
import { useApp } from "@/components/state/AppState";
import { PageHeader, Section } from "@/components/ui/PageHeader";
import { RiskBadge } from "@/components/ui/Status";
import type { Scenario } from "@/lib/data/types";
import { RISK_ORDER } from "@/lib/engine/inventory";
import { formatDate, formatInr, formatInt } from "@/lib/engine/util";

const PRESETS: Array<{ label: string; s: Partial<Scenario> }> = [
  {
    label: "Diarrhoea outbreak: ORS +60%",
    s: { demandSurgePct: 60, surgeMedicineId: "ORS", surgeFacilityId: "all", supplierDelayDays: 0 },
  },
  {
    label: "Dengue season: Paracetamol +80%",
    s: { demandSurgePct: 80, surgeMedicineId: "PCM", surgeFacilityId: "all", supplierDelayDays: 0 },
  },
  {
    label: "State warehouse delay: +10 days",
    s: { demandSurgePct: 0, surgeMedicineId: "all", supplierDelayDays: 10 },
  },
  {
    label: "Everything +30% and 7-day delay",
    s: { demandSurgePct: 30, surgeMedicineId: "all", surgeFacilityId: "all", supplierDelayDays: 7 },
  },
];

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="t-label flex justify-between gap-4">
        <span>{label}</span>
        <output htmlFor={id} className="t-code">
          {value}
          {unit}
        </output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function SimulatorView() {
  const { scenario, setScenario, resetScenario, view, baseline, dataset, medicine, facility } = useApp();
  const medId = useId();
  const facId = useId();
  const slId = useId();

  const rows: Array<[string, number, number, (n: number) => string, boolean]> = [
    ["Critical items", baseline.kpis.criticalItems, view.kpis.criticalItems, formatInt, true],
    ["Stockouts within 7 days", baseline.kpis.stockouts7d, view.kpis.stockouts7d, formatInt, true],
    [`Stockouts within horizon`, baseline.kpis.stockoutsHorizon, view.kpis.stockoutsHorizon, formatInt, true],
    [
      "Facilities at high/critical risk",
      baseline.kpis.facilitiesAtRisk,
      view.kpis.facilitiesAtRisk,
      formatInt,
      true,
    ],
    ["Transfer proposals", baseline.kpis.pendingTransfers, view.kpis.pendingTransfers, formatInt, false],
    ["Procurement cost", baseline.kpis.procurementCostInr, view.kpis.procurementCostInr, formatInr, true],
    ["Units at expiry risk", baseline.kpis.unitsAtExpiryRisk, view.kpis.unitsAtExpiryRisk, formatInt, true],
  ];

  const worsened = useMemo(() => {
    const base = new Map(baseline.items.map((i) => [i.key, i]));
    return view.items
      .filter((i) => RISK_ORDER[i.risk] < RISK_ORDER[base.get(i.key)?.risk ?? "low"])
      .sort(
        (a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || (a.stockoutDay ?? 999) - (b.stockoutDay ?? 999),
      )
      .map((i) => ({ i, before: base.get(i.key)! }));
  }, [view.items, baseline.items]);

  return (
    <>
      <PageHeader kicker="What-if simulator" title="What-if">
        Stress-test the plan. Every screen recalculates instantly with this scenario until you reset it.
      </PageHeader>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario presets">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className="btn-secondary" onClick={() => setScenario(p.s)}>
            {p.label}
          </button>
        ))}
        <button type="button" className="btn-primary" onClick={resetScenario}>
          Reset to baseline
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 desk:grid-cols-2">
        <form
          className="card flex flex-col gap-6 p-4 tab:p-6"
          aria-label="Scenario settings"
          onSubmit={(e) => e.preventDefault()}
        >
          <fieldset className="flex flex-col gap-4">
            <legend className="t-title mb-2">Demand surge</legend>
            <Slider
              label="Extra demand"
              value={scenario.demandSurgePct}
              min={-30}
              max={150}
              step={5}
              unit="%"
              onChange={(v) => setScenario({ demandSurgePct: v })}
            />
            <div className="grid grid-cols-1 gap-4 tab:grid-cols-2">
              <div className="flex flex-col">
                <label htmlFor={medId} className="t-label">
                  Medicine
                </label>
                <select
                  id={medId}
                  className="field"
                  value={scenario.surgeMedicineId}
                  onChange={(e) => setScenario({ surgeMedicineId: e.target.value })}
                >
                  <option value="all">All medicines</option>
                  {dataset.medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col">
                <label htmlFor={facId} className="t-label">
                  Facility
                </label>
                <select
                  id={facId}
                  className="field"
                  value={scenario.surgeFacilityId}
                  onChange={(e) => setScenario({ surgeFacilityId: e.target.value })}
                >
                  <option value="all">All facilities</option>
                  {dataset.facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-4">
            <legend className="t-title mb-2">Supply chain</legend>
            <Slider
              label="Supplier delay"
              value={scenario.supplierDelayDays}
              min={0}
              max={30}
              step={1}
              unit=" days"
              onChange={(v) => setScenario({ supplierDelayDays: v })}
            />
            <Slider
              label="Max transfer transit"
              value={scenario.maxTransitHours}
              min={1}
              max={8}
              step={0.5}
              unit=" h"
              onChange={(v) => setScenario({ maxTransitHours: v })}
            />
            <Slider
              label="Cold-box hold time"
              value={scenario.coldChainMaxHours}
              min={1}
              max={6}
              step={0.5}
              unit=" h"
              onChange={(v) => setScenario({ coldChainMaxHours: v })}
            />
          </fieldset>
          <fieldset className="flex flex-col gap-4">
            <legend className="t-title mb-2">Policy</legend>
            <div className="flex flex-col">
              <label htmlFor={slId} className="t-label">
                Service level (Vital items always ≥ 99%)
              </label>
              <select
                id={slId}
                className="field"
                value={scenario.serviceLevel}
                onChange={(e) => setScenario({ serviceLevel: Number(e.target.value) })}
              >
                <option value={0.9}>90%</option>
                <option value={0.95}>95%</option>
                <option value={0.99}>99%</option>
              </select>
            </div>
            <Slider
              label="Review period"
              value={scenario.reviewPeriodDays}
              min={7}
              max={30}
              step={1}
              unit=" days"
              onChange={(v) => setScenario({ reviewPeriodDays: v })}
            />
            <Slider
              label="Planning horizon"
              value={scenario.horizonDays}
              min={30}
              max={90}
              step={5}
              unit=" days"
              onChange={(v) => setScenario({ horizonDays: v })}
            />
          </fieldset>
        </form>

        <div className="flex flex-col gap-6">
          <div
            className="table-wrap card"
            tabIndex={0}
            role="region"
            aria-label="Baseline versus scenario"
            aria-live="polite"
          >
            <table className="table">
              <caption className="t-label p-2">Baseline vs scenario</caption>
              <thead>
                <tr>
                  <th scope="col">Indicator</th>
                  <th scope="col">Baseline</th>
                  <th scope="col">Scenario</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, b, s, fmt, badWhenUp]) => {
                  const d = s - b;
                  const worse = badWhenUp ? d > 0 : false;
                  return (
                    <tr key={label}>
                      <th scope="row" className="font-normal">
                        {label}
                      </th>
                      <td className="t-code">{fmt(b)}</td>
                      <td className="t-code">{fmt(s)}</td>
                      <td className={`t-code ${worse ? "text-red" : d < 0 ? "text-blue" : ""}`}>
                        {d === 0 ? "no change" : `${d > 0 ? "▲ +" : "▼ "}${fmt(d)}`}
                        {worse ? <span className="sr-only"> (worse)</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Section title="Newly at risk" id="worsened">
            {worsened.length === 0 ? (
              <p className="text-muted">No item gets worse under this scenario.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {worsened.slice(0, 12).map(({ i, before }) => (
                  <li key={i.key} className="card flex flex-wrap items-center gap-2 p-3 text-base">
                    <RiskBadge risk={before.risk} />
                    <span aria-hidden="true">→</span>
                    <span className="sr-only">becomes</span>
                    <RiskBadge risk={i.risk} />
                    <span className="font-medium">
                      {medicine(i.medicineId)?.name} · {facility(i.facilityId)?.name}
                    </span>
                    <span className="t-code text-muted">
                      {i.stockoutDate ? `out ${formatDate(i.stockoutDate)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
