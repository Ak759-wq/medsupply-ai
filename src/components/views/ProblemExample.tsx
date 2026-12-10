"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useApp } from "@/components/state/AppState";
import { getDataset } from "@/lib/data";
import { analyzeNetwork, DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { formatDate, formatInt } from "@/lib/engine/util";

const MEDS = ["X", "Y", "Z"] as const;
const FACS = ["A", "B", "C"] as const;

/**
 * The worked example from the problem statement, computed live by the same engine:
 * X A=5 B=100 C=20 · Y A=80 B=10 C=15 · Z A=20 B=15 C=120.
 */
export function ProblemExample() {
  const { datasetId, setDatasetId } = useApp();
  const a = useMemo(() => analyzeNetwork(getDataset("example"), DEFAULT_SCENARIO), []);
  const item = (f: string, m: string) => a.items.find((i) => i.key === `${f}:${m}`);
  const ax = item("A", "X");
  const bx = item("B", "X");
  const t = a.transfers.find(
    (x) => x.medicineId === "X" && x.fromFacilityId === "B" && x.toFacilityId === "A",
  );
  const active = datasetId === "example";

  return (
    <section
      aria-labelledby="problem-example"
      className="flex flex-col gap-4 py-8"
      data-testid="problem-example"
    >
      <p className="t-title text-accent">Problem example</p>
      <h2 id="problem-example" className="t-sm">
        The A/B/C scenario from the problem statement
      </h2>
      <div className="grid grid-cols-1 gap-6 desk:grid-cols-[2fr_3fr]">
        <div className="table-wrap table-fit card" tabIndex={0} role="region" aria-label="Problem example stock table">
          <table className="table table-compact">
            <caption className="sr-only">Units on hand per medicine and facility</caption>
            <thead>
              <tr>
                <th scope="col">Medicine</th>
                {FACS.map((f) => (
                  <th key={f} scope="col" className="text-right">
                    Facility {f}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MEDS.map((m) => (
                <tr key={m}>
                  <th scope="row" className="font-medium">
                    Medicine {m}
                  </th>
                  {FACS.map((f) => (
                    <td key={f} className="t-code text-right" data-cell={`${m}${f}`}>
                      {formatInt(item(f, m)?.onHand ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="flex flex-col gap-3 text-base">
          <li className="card p-4">
            <span className="mr-2 inline-flex rounded-full bg-red-wash px-2.5 py-0.5 t-label text-red">Critical · Stockout prediction</span>
            Facility A runs out of Medicine X in <strong>{ax?.stockoutDay ?? "—"} days</strong>
            {ax?.stockoutDate ? ` (${formatDate(ax.stockoutDate)})` : ""}.
          </li>
          <li className="card p-4">
            <span className="mr-2 inline-flex rounded-full bg-wash px-2.5 py-0.5 t-label text-accent">Expiry intelligence</span>
            Facility B holds {formatInt(bx?.onHand ?? 0)} units of X; {formatInt(bx?.expiryAtRisk ?? 0)} will
            expire before B can use them — that is surplus.
          </li>
          <li className="card p-4">
            <span className="mr-2 inline-flex rounded-full bg-wash px-2.5 py-0.5 t-label text-accent">Redistribution</span>
            {t ? (
              <>
                Proposed: move{" "}
                <strong>{formatInt(t.quantity)} units of X from Facility B → Facility A</strong> (
                {t.distanceKm} km, ~{t.transitHours} h). Awaiting approval by authorised personnel.
              </>
            ) : (
              "No transfer proposed."
            )}
          </li>
        </ol>
      </div>
      <div className="flex flex-wrap gap-4">
        {active ? (
          <Link href="/transfers" className="btn-primary">
            Review the B → A transfer
          </Link>
        ) : (
          <button type="button" className="btn-primary" onClick={() => setDatasetId("example")}>
            Load the problem example
          </button>
        )}
        {active ? (
          <button type="button" className="btn-secondary" onClick={() => setDatasetId("tumakuru")}>
            Back to Tumakuru district data
          </button>
        ) : null}
      </div>
    </section>
  );
}
