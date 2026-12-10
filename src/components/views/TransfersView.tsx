"use client";

import { useId, useRef, useState } from "react";
import { useApp } from "@/components/state/AppState";
import { PageHeader, Section } from "@/components/ui/PageHeader";
import { Pill, RiskBadge } from "@/components/ui/Status";
import type { TransferProposal } from "@/lib/engine/redistribution";
import { addDays, formatDate, formatInr, formatInt } from "@/lib/engine/util";
import { downloadText } from "./download";

export function TransfersView() {
  const { view, facility, medicine, decisions, decide, undoDecision, persona, audit, log, dataset } =
    useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [rejecting, setRejecting] = useState<TransferProposal | null>(null);
  const [reason, setReason] = useState("");
  const [announce, setAnnounce] = useState("");
  const reasonId = useId();
  const canDecide = persona.role === "district";
  const pending = view.transfers.filter((t) => !decisions[t.id]);

  const day = (d: number | null) =>
    d === null ? "none in horizon" : `${formatDate(addDays(dataset.asOfDate, d))} (day ${d})`;

  function approve(t: TransferProposal) {
    decide(t.id, "approved", "");
    setAnnounce(`Transfer ${t.id} approved.`);
  }
  function openReject(t: TransferProposal) {
    setRejecting(t);
    setReason("");
    dialog.current?.showModal();
  }
  function confirmReject() {
    if (!rejecting || reason.trim().length < 3) return;
    decide(rejecting.id, "rejected", reason.trim().slice(0, 200));
    setAnnounce(`Transfer ${rejecting.id} rejected. Procurement plan updated.`);
    dialog.current?.close();
    setRejecting(null);
  }
  function note(t: TransferProposal) {
    const m = medicine(t.medicineId);
    const lines = [
      "STOCK TRANSFER NOTE (SIMULATED — MedSupply AI)",
      `Proposal: ${t.id}`,
      `Date: ${dataset.asOfDate}`,
      `From: ${facility(t.fromFacilityId)?.name}`,
      `To: ${facility(t.toFacilityId)?.name}`,
      `Medicine: ${m?.name} ${m?.strength}`,
      ...t.lots.map((l) => `  Batch ${l.batchNo} · qty ${l.quantity} · expiry ${l.expiryDate}`),
      `Total: ${t.quantity} ${m?.unit}s (${formatInr(t.valueInr)})`,
      `Route: ${t.distanceKm} km, ~${t.transitHours} h${t.coldChain ? " · COLD CHAIN 2–8 °C, vaccine carrier with conditioned ice packs" : ""}`,
      `Approval: ${decisions[t.id]?.status ?? "PENDING"} ${decisions[t.id] ? `by ${decisions[t.id]!.by} at ${decisions[t.id]!.at}` : ""}`,
      "",
      "Dispatched by: ____________   Received by: ____________",
    ];
    downloadText(`${t.id}.txt`, lines.join("\r\n"), "text/plain");
    log("Transfer note downloaded", t.id);
  }

  return (
    <>
      <PageHeader kicker="Smart resource redistribution" title="Transfers">
        Facilities with predicted shortages are matched to facilities with surplus — first stock that would
        otherwise expire, then spare stock beyond the donor&apos;s own lead-time-plus-review need. Every
        proposal passes transit-time, cold-chain and shelf-life checks, and needs approval from the district
        supply officer.
      </PageHeader>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {!canDecide ? (
        <p className="card mb-6 border-blue p-4 text-blue">
          You are viewing as a facility pharmacist. Only the district supply officer can approve or reject
          transfers; you can flag one as urgent.
        </p>
      ) : null}
      <p className="mb-4 text-lg">
        <span className="font-medium">{pending.length}</span> pending ·{" "}
        {view.transfers.length - pending.length} decided
      </p>

      <h2 className="sr-only">Transfer proposals</h2>
      <ol className="grid grid-cols-1 gap-6 desk:grid-cols-2">
        {view.transfers.map((t) => {
          const d = decisions[t.id];
          const m = medicine(t.medicineId);
          return (
            <li key={t.id} className="card flex flex-col gap-3 p-4 tab:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <RiskBadge risk={t.priority} />
                {t.coldChain ? (
                  <Pill tone="blue" icon="clock">
                    Cold chain
                  </Pill>
                ) : null}
                {d ? (
                  <Pill
                    tone={d.status === "approved" ? "ink" : "red"}
                    icon={d.status === "approved" ? "check" : "octagon"}
                  >
                    {d.status === "approved" ? "Approved" : "Rejected"}
                  </Pill>
                ) : (
                  <Pill tone="muted" icon="clock">
                    Awaiting decision
                  </Pill>
                )}
              </div>
              <h3 className="t-label text-[22px]">
                {formatInt(t.quantity)} × {m?.name}
                <span className="block text-base font-normal text-muted">
                  {facility(t.fromFacilityId)?.name} → {facility(t.toFacilityId)?.name}
                </span>
              </h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-base">
                <dt className="text-muted">Route</dt>
                <dd className="t-code">
                  {t.distanceKm} km · {t.transitHours} h
                </dd>
                <dt className="text-muted">Value</dt>
                <dd className="t-code">{formatInr(t.valueInr)}</dd>
                <dt className="text-muted">Saved from expiry</dt>
                <dd className="t-code">
                  {formatInt(t.wasteAvoidedUnits)} ({formatInr(t.wasteAvoidedInr)})
                </dd>
                <dt className="text-muted">Receiver stockout</dt>
                <dd>
                  <span className="t-code">{day(t.receiverStockoutBefore)}</span> →{" "}
                  <span className="t-code">{day(t.receiverStockoutAfter)}</span>
                </dd>
              </dl>
              <details>
                <summary className="t-label cursor-pointer">Batches and constraint checks</summary>
                <ul className="mt-2 list-disc pl-6 text-base">
                  {t.lots.map((l) => (
                    <li key={l.batchId}>
                      <span className="t-code">{l.batchNo}</span>: {formatInt(l.quantity)} units, expires{" "}
                      {formatDate(l.expiryDate)}
                    </li>
                  ))}
                </ul>
                <ul className="mt-2 flex flex-col gap-1 text-base">
                  {t.checks.map((c) => (
                    <li key={c} className="flex gap-2">
                      <span aria-hidden="true">✓</span>
                      <span>
                        <span className="sr-only">Check passed: </span>
                        {c}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
              {d ? (
                <p className="text-base text-muted">
                  {d.status === "approved" ? "Approved" : "Rejected"} by {d.by} on{" "}
                  {new Date(d.at).toLocaleString("en-IN")}
                  {d.note ? ` — “${d.note}”` : ""}
                </p>
              ) : null}
              <div className="mt-auto flex flex-wrap gap-2">
                {canDecide && !d ? (
                  <>
                    <button type="button" className="btn-primary" onClick={() => approve(t)}>
                      Approve<span className="sr-only"> transfer {t.id}</span>
                    </button>
                    <button type="button" className="btn-danger" onClick={() => openReject(t)}>
                      Reject<span className="sr-only"> transfer {t.id}</span>
                    </button>
                  </>
                ) : null}
                {canDecide && d ? (
                  <button type="button" className="btn-secondary" onClick={() => undoDecision(t.id)}>
                    Reopen
                  </button>
                ) : null}
                {!canDecide && !d ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      log("Flagged urgent", t.id);
                      setAnnounce(`Flagged ${t.id} as urgent for the district officer.`);
                    }}
                  >
                    Flag as urgent
                  </button>
                ) : null}
                <button type="button" className="btn-secondary" onClick={() => note(t)}>
                  Transfer note
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {view.transfers.length === 0 ? <p>No transfers are needed for this view.</p> : null}

      {view.blockedTransfers.length ? (
        <Section title="Not possible, and why" id="blocked">
          <ul className="flex flex-col gap-2">
            {view.blockedTransfers.map((b, i) => (
              <li key={i} className="card flex gap-2 p-3 text-base">
                <span className="font-medium">
                  {medicine(b.medicineId)?.name} → {facility(b.toFacilityId)?.name}:
                </span>
                <span>{b.reason}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Audit log" id="audit">
        {audit.length === 0 ? (
          <p className="text-muted">
            No decisions yet. Approvals, rejections, imports and persona changes are recorded here (stored in
            this browser).
          </p>
        ) : (
          <div className="table-wrap card" tabIndex={0} role="region" aria-label="Audit log">
            <table className="table">
              <caption className="sr-only">Audit log, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Who</th>
                  <th scope="col">Action</th>
                  <th scope="col">Detail</th>
                </tr>
              </thead>
              <tbody>
                {audit.slice(0, 50).map((a) => (
                  <tr key={a.id}>
                    <td className="t-code whitespace-nowrap">{new Date(a.at).toLocaleString("en-IN")}</td>
                    <td>{a.actor}</td>
                    <td>{a.action}</td>
                    <td>{a.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <dialog
        ref={dialog}
        aria-labelledby="reject-title"
        className="card m-auto w-[min(92vw,520px)] p-6"
        onClose={() => setRejecting(null)}
      >
        <form
          method="dialog"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            confirmReject();
          }}
        >
          <h2 id="reject-title" className="t-label text-[22px]">
            Reject {rejecting?.id}?
          </h2>
          <p className="text-base text-muted">
            The procurement plan will stop counting on this transfer. A reason is recorded in the audit log.
          </p>
          <label htmlFor={reasonId} className="t-label">
            Reason (required)
          </label>
          <textarea
            id={reasonId}
            className="field"
            rows={3}
            maxLength={200}
            required
            minLength={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn-danger" disabled={reason.trim().length < 3}>
              Reject transfer
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
