"use client";

import { useState } from "react";
import { useApp } from "@/components/state/AppState";
import type { BriefResponse } from "@/lib/ai/brief";

/** On-demand AI decision brief ("why + what to do"), Gemini with engine fallback. */
export function BriefCard({
  focus,
  label = "Generate AI decision brief",
}: {
  focus?: { facilityId?: string; medicineId?: string };
  label?: string;
}) {
  const { apiContext } = useApp();
  const [data, setData] = useState<BriefResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...apiContext(), focus: focus ?? {} }),
      });
      if (res.status === 429) throw new Error("Too many requests — please wait a few seconds.");
      if (!res.ok) throw new Error("Could not build the brief.");
      setData((await res.json()) as BriefResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not build the brief.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card flex flex-col gap-4 p-4 tab:p-6" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="t-title">Decision brief</p>
        <button type="button" className="btn-primary" onClick={run} disabled={busy}>
          {busy ? "Building brief…" : data ? "Refresh brief" : label}
        </button>
      </div>
      <div aria-live="polite">
        {error ? (
          <p role="alert" className="text-red">
            {error}
          </p>
        ) : null}
        {data ? (
          <article className="flex flex-col gap-3">
            <p className="text-base text-muted">
              {data.source === "gemini"
                ? `Written by Gemini (${data.model}) from engine facts`
                : "Written by the deterministic engine (Gemini not configured)"}
              {data.note ? ` · ${data.note}` : ""}
            </p>
            <h3 className="t-label text-[22px]">{data.brief.headline}</h3>
            <p>{data.brief.situation}</p>
            {data.brief.drivers.length ? (
              <>
                <h4 className="t-label">Why it is happening</h4>
                <ul className="list-disc pl-6">
                  {data.brief.drivers.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {data.brief.actions.length ? (
              <>
                <h4 className="t-label">What to do</h4>
                <ol className="flex flex-col gap-2">
                  {data.brief.actions.map((a, i) => (
                    <li key={a.factId + i} className="rounded-[10px] border border-line p-3">
                      <p className="font-medium">
                        <span className="t-code mr-2">{a.priority.toUpperCase()}</span>
                        {a.title}
                      </p>
                      <p className="text-muted">{a.detail}</p>
                      <p>
                        <span className="font-medium">Impact:</span> {a.impact}
                      </p>
                      <p className="t-code text-muted">Source fact: {a.factId}</p>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
            {data.brief.watchouts.length ? (
              <>
                <h4 className="t-label">Watch out</h4>
                <ul className="list-disc pl-6">
                  {data.brief.watchouts.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </article>
        ) : !error ? (
          <p className="text-muted">
            Summarises why shortages may occur, which facilities are affected and which action reduces risk
            most.
          </p>
        ) : null}
      </div>
    </div>
  );
}
