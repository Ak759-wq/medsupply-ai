import type { BatchRisk } from "./item";
import type { TransferProposal } from "./redistribution";

export type ExpiryActionKind = "dispose" | "transfer" | "return-swap" | "use-first" | "monitor";

export interface ExpiryAction {
  batch: BatchRisk;
  kind: ExpiryActionKind;
  /** Units the action keeps from being wasted. */
  unitsSaved: number;
  text: string;
  transferId: string | null;
}

/**
 * Decide what to do with each batch that is expired, at risk of expiring unused, or
 * close to expiry. Priority: dispose expired stock → transfer to a facility that will use
 * it → return/swap with the district warehouse (≥ 30 days left) → use first (FEFO).
 */
export function recommendExpiryActions(
  batches: readonly BatchRisk[],
  transfers: readonly TransferProposal[],
  facilityName: (id: string) => string,
): ExpiryAction[] {
  const actions: ExpiryAction[] = [];
  for (const b of batches) {
    if (b.status === "ok") continue;
    if (b.status === "expired") {
      actions.push({
        batch: b,
        kind: "dispose",
        unitsSaved: 0,
        text: `Expired ${-b.daysToExpiry} day(s) ago. Quarantine, record the write-off and dispose under BMW Rules 2016.`,
        transferId: null,
      });
      continue;
    }
    const moves = transfers
      .map((t) => ({ t, lot: t.lots.find((l) => l.batchId === b.batchId) }))
      .filter((x) => x.lot !== undefined);
    const moved = moves.reduce((s, x) => s + (x.lot?.quantity ?? 0), 0);
    if (b.status === "at-risk" && moved > 0) {
      const first = moves[0]!;
      const remainder = Math.max(0, b.projectedExpired - moved);
      actions.push({
        batch: b,
        kind: "transfer",
        unitsSaved: Math.min(moved, b.projectedExpired),
        text: `Send ${moved} units to ${moves.map((m) => facilityName(m.t.toFacilityId)).join(", ")} (proposal ${first.t.id})${remainder > 0 ? `; ${remainder} still at risk, use first` : ""}.`,
        transferId: first.t.id,
      });
    } else if (b.status === "at-risk" && b.daysToExpiry >= 30) {
      actions.push({
        batch: b,
        kind: "return-swap",
        unitsSaved: b.projectedExpired,
        text: `${b.projectedExpired} units will expire unused. Offer to the district warehouse for swap/re-issue while ${b.daysToExpiry} days of shelf life remain.`,
        transferId: null,
      });
    } else if (b.status === "at-risk") {
      actions.push({
        batch: b,
        kind: "use-first",
        unitsSaved: 0,
        text: `${b.projectedExpired} units will expire in ${b.daysToExpiry} days. Dispense this batch first (FEFO) and use in outreach camps.`,
        transferId: null,
      });
    } else {
      actions.push({
        batch: b,
        kind: "monitor",
        unitsSaved: 0,
        text: `Expires in ${b.daysToExpiry} days; consumption is on track to use it. Keep FEFO order.`,
        transferId: null,
      });
    }
  }
  const order: Record<ExpiryActionKind, number> = {
    dispose: 0,
    transfer: 1,
    "return-swap": 2,
    "use-first": 3,
    monitor: 4,
  };
  return actions.sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      b.batch.valueAtRiskInr - a.batch.valueAtRiskInr ||
      a.batch.daysToExpiry - b.batch.daysToExpiry,
  );
}
