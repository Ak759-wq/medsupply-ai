"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useApp } from "@/components/state/AppState";
import { Kpi } from "@/components/ui/Kpi";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pill } from "@/components/ui/Status";
import type { ExpiryActionKind } from "@/lib/engine/expiry";
import { formatDate, formatInr, formatInt } from "@/lib/engine/util";

const KIND: Record<
  ExpiryActionKind,
  {
    label: string;
    tone: "red" | "blue" | "ink" | "muted";
    icon: "octagon" | "triangle" | "circle" | "check" | "clock";
  }
> = {
  dispose: { label: "Dispose", tone: "red", icon: "octagon" },
  transfer: { label: "Transfer", tone: "blue", icon: "circle" },
  "return-swap": { label: "Return / swap", tone: "blue", icon: "clock" },
  "use-first": { label: "Use first", tone: "red", icon: "triangle" },
  monitor: { label: "Monitor", tone: "muted", icon: "check" },
};

export function ExpiryView() {
  const { view, facility, medicine } = useApp();
  const [showMonitor, setShowMonitor] = useState(false);
  const toggleId = useId();
  const actions = view.expiryActions.filter((a) => showMonitor || a.kind !== "monitor");
  const k = view.kpis;

  return (
    <>
      <PageHeader kicker="Medicine expiry intelligence" title="Expiry">
        A batch is &ldquo;at risk&rdquo; when the FEFO simulation shows units still on the shelf on their
        expiry date at the facility&apos;s forecast rate (180-day look-ahead). Each one gets the action that
        saves the most stock.
      </PageHeader>
      <dl className="grid grid-cols-1 gap-4 tab:grid-cols-2 desk:grid-cols-4">
        <Kpi label="Units projected to expire unused" value={formatInt(k.unitsAtExpiryRisk)} tone="blue" />
        <Kpi label="Value at risk" value={formatInr(k.valueAtExpiryRiskInr)} tone="red" />
        <Kpi
          label="Wastage avoidable"
          value={formatInr(k.wastageAvoidableInr)}
          tone="blue"
          hint="transfers + warehouse swaps"
        />
        <Kpi
          label="Expired units on shelf"
          value={formatInt(k.expiredOnShelfUnits)}
          tone={k.expiredOnShelfUnits ? "red" : "ink"}
          hint="quarantine and dispose"
        />
      </dl>
      <div className="mt-8 flex items-center gap-3">
        <input
          id={toggleId}
          type="checkbox"
          className="h-6 w-6 accent-[#1F4E6B]"
          checked={showMonitor}
          onChange={(e) => setShowMonitor(e.target.checked)}
        />
        <label htmlFor={toggleId}>Also show batches expiring within 90 days that will be used in time</label>
      </div>
      <div
        className="table-wrap card mt-4"
        tabIndex={0}
        role="region"
        aria-label="Expiry actions table, scrolls horizontally"
      >
        <table className="table">
          <caption className="sr-only">Batches at expiry risk with recommended actions</caption>
          <thead>
            <tr>
              <th scope="col">Action</th>
              <th scope="col">Medicine · batch</th>
              <th scope="col">Facility</th>
              <th scope="col">Qty</th>
              <th scope="col">Expires</th>
              <th scope="col">Unused</th>
              <th scope="col">Value</th>
              <th scope="col">Recommendation</th>
            </tr>
          </thead>
          <tbody>
            {actions.map((a) => (
              <tr key={a.batch.batchId}>
                <td>
                  <Pill tone={KIND[a.kind].tone} icon={KIND[a.kind].icon}>
                    {KIND[a.kind].label}
                  </Pill>
                </td>
                <th scope="row" className="font-medium">
                  {medicine(a.batch.medicineId)?.name}
                  <span className="t-code block font-normal text-muted">{a.batch.batchNo}</span>
                </th>
                <td>{facility(a.batch.facilityId)?.name}</td>
                <td className="t-code">{formatInt(a.batch.quantity)}</td>
                <td className="t-code whitespace-nowrap">
                  {formatDate(a.batch.expiryDate)}
                  <span className="block text-muted">
                    {a.batch.daysToExpiry < 0
                      ? `${-a.batch.daysToExpiry} d ago`
                      : `${a.batch.daysToExpiry} d left`}
                  </span>
                </td>
                <td className="t-code">{formatInt(a.batch.projectedExpired)}</td>
                <td className="t-code">
                  {formatInr(
                    a.batch.daysToExpiry < 0
                      ? a.batch.quantity * (medicine(a.batch.medicineId)?.unitCostInr ?? 0)
                      : a.batch.valueAtRiskInr,
                  )}
                </td>
                <td className="min-w-[280px]">
                  {a.text}
                  {a.transferId ? (
                    <Link className="ml-1 underline underline-offset-4" href="/transfers">
                      Review transfer
                    </Link>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
