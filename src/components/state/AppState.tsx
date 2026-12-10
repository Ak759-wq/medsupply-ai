"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getDataset, type DatasetId } from "@/lib/data";
import type { Batch, Dataset, Facility, Medicine, Persona, Scenario } from "@/lib/data/types";
import { analyzeNetwork, DEFAULT_SCENARIO, scopeToPersona, type NetworkAnalysis } from "@/lib/engine/analyze";

export type DecisionStatus = "approved" | "rejected";

export interface Decision {
  status: DecisionStatus;
  by: string;
  at: string;
  note: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

interface Persisted {
  datasetId: DatasetId;
  persona: Persona;
  scenario: Scenario;
  decisions: Record<string, Decision>;
  audit: AuditEntry[];
  importedBatches: Batch[] | null;
  importedName: string | null;
}

const STORAGE_KEY = "medsupply:v1";

const INITIAL: Persisted = {
  datasetId: "tumakuru",
  persona: { role: "district", facilityId: "DH-TMK" },
  scenario: DEFAULT_SCENARIO,
  decisions: {},
  audit: [],
  importedBatches: null,
  importedName: null,
};

export interface AppState extends Persisted {
  hydrated: boolean;
  dataset: Dataset;
  /** Whole-network analysis for the current scenario. */
  full: NetworkAnalysis;
  /** Analysis scoped to the current persona. */
  view: NetworkAnalysis;
  /** Persona-scoped analysis with the default scenario (for what-if comparison). */
  baseline: NetworkAnalysis;
  actorLabel: string;
  facility: (id: string) => Facility | undefined;
  medicine: (id: string) => Medicine | undefined;
  setPersona: (p: Persona) => void;
  setScenario: (s: Partial<Scenario>) => void;
  resetScenario: () => void;
  setDatasetId: (id: DatasetId) => void;
  decide: (transferId: string, status: DecisionStatus, note: string) => void;
  undoDecision: (transferId: string) => void;
  log: (action: string, detail: string) => void;
  importBatches: (batches: Batch[], name: string) => void;
  clearImport: () => void;
  /** Body fragment the AI routes need to recompute the same analysis server-side. */
  apiContext: () => Record<string, unknown>;
}

const Ctx = createContext<AppState | null>(null);

function load(): Persisted {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL;
    const p = JSON.parse(raw) as Partial<Persisted>;
    return {
      ...INITIAL,
      ...p,
      scenario: { ...DEFAULT_SCENARIO, ...(p.scenario ?? {}) },
      decisions: p.decisions ?? {},
      audit: Array.isArray(p.audit) ? p.audit.slice(0, 200) : [],
    };
  } catch {
    return INITIAL;
  }
}

/**
 * Client-side application state. The engine is pure and fast (~50 ms for the whole
 * district), so analyses are recomputed in memory with useMemo whenever inputs change.
 * Decisions and the audit log persist in localStorage (simulated workflow).
 */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(INITIAL);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // Restore persisted state after mount so server and first client render match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(load());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage full or disabled: state still works for this session */
    }
  }, [state, hydrated]);

  const baseDataset = useMemo(() => getDataset(state.datasetId), [state.datasetId]);
  const dataset = useMemo<Dataset>(
    () =>
      state.importedBatches && state.datasetId === "tumakuru"
        ? { ...baseDataset, batches: state.importedBatches }
        : baseDataset,
    [baseDataset, state.importedBatches, state.datasetId],
  );
  const rejected = useMemo(
    () =>
      Object.entries(state.decisions)
        .filter(([, d]) => d.status === "rejected")
        .map(([id]) => id)
        .sort(),
    [state.decisions],
  );
  const rejectedKey = rejected.join("|");
  const full = useMemo(
    () =>
      analyzeNetwork(dataset, state.scenario, {
        rejectedTransferIds: rejectedKey ? rejectedKey.split("|") : [],
      }),
    [dataset, state.scenario, rejectedKey],
  );
  const view = useMemo(() => scopeToPersona(full, state.persona), [full, state.persona]);
  const baselineFull = useMemo(() => analyzeNetwork(dataset, DEFAULT_SCENARIO), [dataset]);
  const baseline = useMemo(() => scopeToPersona(baselineFull, state.persona), [baselineFull, state.persona]);

  const facMap = useMemo(() => new Map(dataset.facilities.map((f) => [f.id, f])), [dataset]);
  const medMap = useMemo(() => new Map(dataset.medicines.map((m) => [m.id, m])), [dataset]);
  const facility = useCallback((id: string) => facMap.get(id), [facMap]);
  const medicine = useCallback((id: string) => medMap.get(id), [medMap]);

  const actorLabel =
    state.persona.role === "district"
      ? "District supply officer"
      : `Pharmacist, ${facMap.get(state.persona.facilityId)?.name ?? state.persona.facilityId}`;

  const pushAudit = useCallback(
    (p: Persisted, actor: string, action: string, detail: string): AuditEntry[] => {
      const entry: AuditEntry = {
        id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        actor,
        action,
        detail,
      };
      return [entry, ...p.audit].slice(0, 200);
    },
    [],
  );

  const value = useMemo<AppState>(
    () => ({
      ...state,
      hydrated,
      dataset,
      full,
      view,
      baseline,
      actorLabel,
      facility,
      medicine,
      setPersona: (persona) =>
        setState((p) => ({
          ...p,
          persona,
          audit: pushAudit(
            p,
            "System",
            "Persona switched",
            persona.role === "district"
              ? "District supply officer"
              : `Facility pharmacist (${persona.facilityId})`,
          ),
        })),
      setScenario: (s) => setState((p) => ({ ...p, scenario: { ...p.scenario, ...s } })),
      resetScenario: () => setState((p) => ({ ...p, scenario: DEFAULT_SCENARIO })),
      setDatasetId: (datasetId) => {
        const d = getDataset(datasetId);
        setState((p) => ({
          ...p,
          datasetId,
          decisions: {},
          persona: { ...p.persona, facilityId: d.facilities[0]!.id },
          audit: pushAudit(p, actorLabel, "Dataset switched", d.name),
        }));
      },
      decide: (transferId, status, note) =>
        setState((p) => ({
          ...p,
          decisions: {
            ...p.decisions,
            [transferId]: { status, note, by: actorLabel, at: new Date().toISOString() },
          },
          audit: pushAudit(
            p,
            actorLabel,
            status === "approved" ? "Transfer approved" : "Transfer rejected",
            `${transferId}${note ? ` — ${note}` : ""}`,
          ),
        })),
      undoDecision: (transferId) =>
        setState((p) => {
          const rest = { ...p.decisions };
          delete rest[transferId];
          return { ...p, decisions: rest, audit: pushAudit(p, actorLabel, "Decision reopened", transferId) };
        }),
      log: (action, detail) => setState((p) => ({ ...p, audit: pushAudit(p, actorLabel, action, detail) })),
      importBatches: (batches, name) =>
        setState((p) => ({
          ...p,
          datasetId: "tumakuru",
          importedBatches: batches,
          importedName: name,
          decisions: {},
          audit: pushAudit(p, actorLabel, "Inventory imported", `${batches.length} batch rows from ${name}`),
        })),
      clearImport: () =>
        setState((p) => ({
          ...p,
          importedBatches: null,
          importedName: null,
          audit: pushAudit(p, actorLabel, "Import cleared", "Back to seeded stock"),
        })),
      apiContext: () => ({
        datasetId: state.datasetId,
        scenario: state.scenario,
        persona: state.persona,
        rejectedTransferIds: rejected,
        ...(state.importedBatches && state.datasetId === "tumakuru"
          ? { batchesOverride: state.importedBatches }
          : {}),
      }),
    }),
    [state, hydrated, dataset, full, view, baseline, actorLabel, facility, medicine, pushAudit, rejected],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside AppStateProvider");
  return v;
}
