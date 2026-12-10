"use client";

import { useId, useMemo, useState } from "react";
import { useApp } from "@/components/state/AppState";
import { Kpi } from "@/components/ui/Kpi";
import { PageHeader } from "@/components/ui/PageHeader";
import { UrgencyBadge } from "@/components/ui/Status";
import { procurementToCsv } from "@/lib/engine/exports";
import { formatInr, formatInt } from "@/lib/engine/util";
import { downloadText } from "./download";

const RANK = { emergency: 0, "order-now": 1, planned: 2, none: 3 } as const;

export function ProcurementView() {
  const { view, dataset, facility, medicine, log } = useApp();
  const [showCovered, setShowCovered] = useState(false);
  const toggleId = useId();
  const lines = useMemo(
    () =>
      view.procurement
        .filter((p) => showCovered || p.orderQty > 0)
        .sort((a, b) => RANK[a.urgency] - RANK[b.urgency] || b.costInr - a.costInr),
    [view.procurement, showCovered],
  );
  const toOrder = view.procurement.filter((p) => p.orderQty > 0);
  const emergency = toOrder.filter((p) => p.urgency === "emergency").length;

  function exportCsv() {
    downloadText(
      `medsupply-procurement-${dataset.asOfDate}.csv`,
      procurementToCsv(view, dataset, showCovered),
      "text/csv",
    );
    log("Procurement CSV exported", `${toOrder.length} order lines`);
  }

  return (
    <>
      <PageHeader kicker="Intelligent procurement planning" title="Procurement">
        Periodic-review, order-up-to policy: order = forecast over (lead time + review period) + safety stock
        − usable stock − pending supply − planned transfers in + transfers out, rounded up to whole packs.
        Vital medicines are planned at 99% service level.
      </PageHeader>
      <dl className="grid grid-cols-1 gap-4 tab:grid-cols-3">
        <Kpi label="Order lines" value={formatInt(toOrder.length)} />
        <Kpi
          label="Emergency indents"
          value={formatInt(emergency)}
          tone={emergency ? "red" : "ink"}
          hint="can't wait for normal lead time"
        />
        <Kpi label="Total cost" value={formatInr(view.kpis.procurementCostInr)} tone="blue" />
      </dl>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <input
            id={toggleId}
            type="checkbox"
            className="h-6 w-6 accent-[#0443B5]"
            checked={showCovered}
            onChange={(e) => setShowCovered(e.target.checked)}
          />
          <label htmlFor={toggleId}>Show covered items too</label>
        </div>
        <button type="button" className="btn-primary" onClick={exportCsv}>
          Export CSV
        </button>
      </div>
      <div
        className="table-wrap card mt-4"
        tabIndex={0}
        role="region"
        aria-label="Procurement plan table, scrolls horizontally"
      >
        <table className="table">
          <caption className="sr-only">Procurement plan by facility and medicine</caption>
          <thead>
            <tr>
              <th scope="col">Urgency</th>
              <th scope="col">Medicine</th>
              <th scope="col">Facility</th>
              <th scope="col">Order</th>
              <th scope="col">Cost</th>
              <th scope="col">Position / target</th>
              <th scope="col">Why</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((p) => {
              const m = medicine(p.medicineId);
              return (
                <tr key={`${p.facilityId}:${p.medicineId}`}>
                  <td>
                    <UrgencyBadge urgency={p.urgency} />
                  </td>
                  <th scope="row" className="font-medium">
                    {m?.name}
                    <span className="block text-base font-normal text-muted">{m?.strength}</span>
                  </th>
                  <td>{facility(p.facilityId)?.name}</td>
                  <td className="t-code whitespace-nowrap">
                    {formatInt(p.orderQty)}
                    <span className="block text-muted">
                      {p.packs} × {m?.packSize}
                    </span>
                  </td>
                  <td className="t-code">{formatInr(p.costInr)}</td>
                  <td className="t-code whitespace-nowrap">
                    {formatInt(p.inventoryPosition)} / {formatInt(p.orderUpTo)}
                  </td>
                  <td className="min-w-[280px] text-base">{p.rationale}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {lines.length === 0 ? (
        <p className="mt-4">Nothing to order this cycle — stock and planned transfers cover the window.</p>
      ) : null}
    </>
  );
}
