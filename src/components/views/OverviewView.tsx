"use client";

import Link from "next/link";
import { BriefCard } from "@/components/assistant/BriefCard";
import { useApp } from "@/components/state/AppState";
import { Kpi } from "@/components/ui/Kpi";
import { Section } from "@/components/ui/PageHeader";
import { RiskBadge } from "@/components/ui/Status";
import { HeroArt } from "@/components/brand/Emblem";
import { CoreFeatures } from "./CoreFeatures";
import { ProblemExample } from "./ProblemExample";
import { formatDate, formatInr, formatInt } from "@/lib/engine/util";

export function OverviewView() {
  const { view, facility, medicine, persona, decisions } = useApp();
  const k = view.kpis;
  const pending = view.transfers.filter((t) => !decisions[t.id]).length;
  const top = view.insights.slice(0, 3);
  const scope = persona.role === "district" ? "district" : (facility(persona.facilityId)?.name ?? "facility");

  return (
    <>
      <section
        aria-labelledby="hero"
        className="flex flex-col items-center gap-6 pt-14 text-center tab:pt-20"
      >
        <p className="t-label text-accent">
          Last-mile medicine supply, {persona.role === "district" ? "district view" : "your facility"}
        </p>
        <h1 id="hero" className="t-display max-w-[16ch] desk:text-[96px]">
          Prevent stockouts <em className="sky-text">before they happen.</em>
        </h1>
        <p className="max-w-[58ch] text-lg text-muted">
          MedSupply forecasts every medicine at every facility, predicts the day it runs out, finds stock that
          will expire unused elsewhere and proposes transfers and orders — each with the reasoning a supply
          officer can check.
        </p>
        <div className="flex flex-col items-center gap-3">
          <Link href="/stockouts" className="btn-pill">
            Review stockout risks
          </Link>
          <Link href="/transfers" className="text-base text-accent underline underline-offset-4">
            {pending} transfer{pending === 1 ? "" : "s"} awaiting decision
          </Link>
        </div>
        <div className="-mx-4 mt-2 w-[calc(100%+32px)] tab:-mx-12 tab:w-[calc(100%+96px)] desk:-mx-[100px] desk:w-[calc(100%+200px)]">
          <HeroArt />
        </div>
      </section>

      <section aria-labelledby="kpis" className="py-6">
        <h2 id="kpis" className="sr-only">
          Key indicators for the {scope}
        </h2>
        <dl className="grid grid-cols-1 gap-4 tab:grid-cols-2 desk:grid-cols-4">
          <Kpi
            label="Facilities at high/critical risk"
            value={formatInt(k.facilitiesAtRisk)}
            tone={k.facilitiesAtRisk ? "red" : "ink"}
            hint={
              persona.role === "district"
                ? `of ${view.items.length ? new Set(view.items.map((i) => i.facilityId)).size : 0} facilities`
                : "your facility"
            }
          />
          <Kpi
            label="Stockouts predicted in 7 days"
            value={formatInt(k.stockouts7d)}
            tone={k.stockouts7d ? "red" : "ink"}
            hint={`${k.stockoutsHorizon} within ${view.scenario.horizonDays} days`}
          />
          <Kpi
            label="Units at expiry risk"
            value={formatInt(k.unitsAtExpiryRisk)}
            tone="blue"
            hint={`${formatInr(k.valueAtExpiryRiskInr)} would be wasted`}
          />
          <Kpi
            label="Wastage avoidable"
            value={formatInr(k.wastageAvoidableInr)}
            tone="blue"
            hint="via transfers and warehouse swaps"
          />
        </dl>
      </section>

      <CoreFeatures />

      <div className="grid grid-cols-1 items-stretch gap-8 desk:grid-cols-[3fr_2fr]">
        <Section
          title="Today's decisions"
          id="decisions"
          actions={
            <Link href="/transfers" className="font-medium text-accent underline underline-offset-4">
              See all decisions
            </Link>
          }
        >
          {top.length === 0 ? (
            <p>No medicine is predicted to run out in the planning window. 🎉</p>
          ) : (
            <ol className="flex flex-1 flex-col gap-4">
              {top.map((ins) => (
                <li key={ins.id} className="card flex flex-1 flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <RiskBadge risk={ins.severity} />
                    <span className="t-code text-muted">
                      {medicine(ins.medicineId)?.ven === "V" ? "VITAL" : "ESSENTIAL"}
                    </span>
                  </div>
                  <h3 className="text-[18px] font-semibold leading-snug">{ins.title}</h3>
                  <ul className="list-disc pl-6 text-base">
                    {ins.why.slice(0, 3).map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <p>
                    <span className="font-medium">Do:</span> {ins.action}
                  </p>
                  <p className="text-muted">{ins.impact}</p>
                  <div className="mt-auto flex flex-wrap gap-4">
                    <Link
                      className="text-accent underline underline-offset-4"
                      href={`/stockouts?item=${encodeURIComponent(`${ins.facilityId}:${ins.medicineId}`)}`}
                    >
                      See forecast for {medicine(ins.medicineId)?.name} at {facility(ins.facilityId)?.name}
                    </Link>
                    {ins.transferIds.length ? (
                      <Link className="text-accent underline underline-offset-4" href="/transfers">
                        Open transfer proposal
                      </Link>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Section>
        <Section title="AI brief" id="brief">
          <BriefCard />
          <div className="card flex flex-1 flex-col p-4 text-base">
            <h3 className="text-[18px] font-semibold leading-snug">Coming up</h3>
            <ul className="mt-2 flex flex-col gap-1">
              {view.items
                .filter((i) => i.stockoutDate)
                .sort((a, b) => (a.stockoutDay ?? 0) - (b.stockoutDay ?? 0))
                .slice(0, 6)
                .map((i) => (
                  <li key={i.key} className="flex justify-between gap-4">
                    <span>
                      {medicine(i.medicineId)?.name} · {facility(i.facilityId)?.name}
                    </span>
                    <span className="t-code whitespace-nowrap tabular-nums">{formatDate(i.stockoutDate!)}</span>
                  </li>
                ))}
            </ul>
          </div>
        </Section>
      </div>
      <ProblemExample />
    </>
  );
}
