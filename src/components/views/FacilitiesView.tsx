"use client";

import { useMemo } from "react";
import { useApp } from "@/components/state/AppState";
import { PageHeader, Section } from "@/components/ui/PageHeader";
import { Pill, RiskBadge } from "@/components/ui/Status";
import { RISK_ORDER, type RiskLevel } from "@/lib/engine/inventory";

const W = 720;
const H = 420;

export function FacilitiesView() {
  const { dataset, full, view, persona } = useApp();
  const facilities =
    persona.role === "district"
      ? dataset.facilities
      : dataset.facilities.filter((f) => f.id === persona.facilityId);

  const stats = useMemo(
    () =>
      dataset.facilities.map((f) => {
        const items = full.items.filter((i) => i.facilityId === f.id);
        const count = (r: RiskLevel) => items.filter((i) => i.risk === r).length;
        const worst = items.reduce<RiskLevel>(
          (w, i) => (RISK_ORDER[i.risk] < RISK_ORDER[w] ? i.risk : w),
          "low",
        );
        return {
          f,
          worst,
          critical: count("critical"),
          high: count("high"),
          medium: count("medium"),
          expiring: items.reduce((s, i) => s + i.expiryAtRisk, 0),
        };
      }),
    [dataset.facilities, full.items],
  );

  const lats = dataset.facilities.map((f) => f.lat);
  const lngs = dataset.facilities.map((f) => f.lng);
  const [minLat, maxLat, minLng, maxLng] = [
    Math.min(...lats),
    Math.max(...lats),
    Math.min(...lngs),
    Math.max(...lngs),
  ];
  const px = (lng: number) => 60 + ((lng - minLng) / Math.max(1e-6, maxLng - minLng)) * (W - 200);
  const py = (lat: number) => 50 + (1 - (lat - minLat) / Math.max(1e-6, maxLat - minLat)) * (H - 110);
  const pos = new Map(dataset.facilities.map((f) => [f.id, { x: px(f.lng), y: py(f.lat) }]));
  const color = (r: RiskLevel) =>
    r === "critical" ? "#9B2C2C" : r === "high" ? "#7A5200" : r === "medium" ? "#1F4E6B" : "#2F5D46";
  const desc = stats
    .map(
      (s) =>
        `${s.f.name}: worst risk ${s.worst}, ${s.critical} critical and ${s.high} high items${s.f.coldChain ? "" : ", no working cold chain"}.`,
    )
    .join(" ");

  return (
    <>
      <PageHeader kicker={dataset.district} title="Facilities">
        Approximate locations of the facilities, their worst stockout risk and the transfer routes the engine
        proposes.
      </PageHeader>
      <div className="grid grid-cols-1 gap-6 desk:grid-cols-[3fr_2fr]">
        <figure className="card p-4">
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Facility map, scrolls horizontally on small screens"
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-auto w-full min-w-[560px]"
              role="img"
              aria-labelledby="map-t map-d"
            >
              <title id="map-t">{`Schematic map of ${dataset.district} facilities and proposed transfers`}</title>
              <desc id="map-d">{desc}</desc>
              <defs>
                <marker
                  id="arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M0 0L10 5L0 10z" fill="#1F4E6B" />
                </marker>
              </defs>
              {view.transfers.map((t) => {
                const a = pos.get(t.fromFacilityId);
                const b = pos.get(t.toFacilityId);
                if (!a || !b) return null;
                return (
                  <line
                    key={t.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#1F4E6B"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                    markerEnd="url(#arrow)"
                    opacity="0.7"
                  />
                );
              })}
              {stats.map((s) => {
                const p = pos.get(s.f.id)!;
                const r = s.f.type === "DH" ? 16 : s.f.type === "CHC" ? 12 : 9;
                return (
                  <g key={s.f.id}>
                    <circle cx={p.x} cy={p.y} r={r} fill={color(s.worst)} stroke="#EEECE7" strokeWidth="3" />
                    {!s.f.coldChain ? (
                      <path
                        d={`M${p.x - r} ${p.y - r}L${p.x + r} ${p.y + r}`}
                        stroke="#EEECE7"
                        strokeWidth="3"
                      />
                    ) : null}
                    <text x={p.x + r + 6} y={p.y - 2} fontSize="16" fontWeight="600" fill="#1E2B34">
                      {s.f.name.replace("District Hospital", "DH")}
                    </text>
                    <text x={p.x + r + 6} y={p.y + 16} fontSize="14" fill={color(s.worst)}>
                      {s.worst === "low" ? "OK" : `${s.worst.toUpperCase()} · ${s.critical + s.high} urgent`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <figcaption className="mt-2 text-base text-muted">
            Dashed blue arrows: proposed transfers. A white slash marks a facility without working cold chain.
            Positions are schematic.
          </figcaption>
        </figure>
        <Section title="Facility status" id="fac-list">
          <ul className="flex flex-col gap-3">
            {stats
              .filter((s) => facilities.some((f) => f.id === s.f.id))
              .map((s) => (
                <li key={s.f.id} className="card flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="t-label text-[20px]">{s.f.name}</h3>
                    <RiskBadge risk={s.worst} />
                  </div>
                  <p className="text-base text-muted">
                    {s.f.type} · {s.f.block} block ·{" "}
                    <span className="t-code">
                      {s.f.lat.toFixed(3)}, {s.f.lng.toFixed(3)}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2 text-base">
                    <span>{s.critical} critical</span>·<span>{s.high} high</span>·
                    <span>{s.medium} medium</span>·
                    <span>{s.expiring.toLocaleString("en-IN")} units expiring unused</span>
                  </div>
                  <div>
                    {s.f.coldChain ? (
                      <Pill tone="ink" icon="check">
                        Cold chain working
                      </Pill>
                    ) : (
                      <Pill tone="red" icon="octagon">
                        No cold chain (ILR under repair)
                      </Pill>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        </Section>
      </div>
    </>
  );
}
