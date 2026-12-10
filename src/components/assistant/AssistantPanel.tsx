"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useApp } from "@/components/state/AppState";

interface Msg {
  role: "user" | "assistant";
  text: string;
  source?: string;
  facts?: string[];
  followUps?: string[];
}

const STARTERS = [
  "Which medicines will run out this week?",
  "Why is oxytocin at risk at PHC Kora?",
  "What should I order now?",
  "What is expiring unused?",
];

/** "Ask MedSupply" chat, grounded on the engine's computed facts (Gemini when configured). */
export function AssistantPanel({ onClose }: { onClose: () => void }) {
  const { apiContext, persona, actorLabel } = useApp();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const inputId = useId();

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    onClose();
    requestAnimationFrame(() => document.getElementById("assistant-launcher")?.focus());
  }

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setError(null);
    const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
    setMessages((m) => [...m, { role: "user", text: q }]);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...apiContext(), question: q.slice(0, 2000), history }),
      });
      if (res.status === 429)
        throw new Error("You're asking quickly. Please wait a few seconds and try again.");
      if (!res.ok) throw new Error("The assistant could not answer that request.");
      const data = (await res.json()) as {
        answer: string;
        source: string;
        usedFacts: string[];
        followUps: string[];
      };
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: data.answer,
          source: data.source,
          facts: data.usedFacts,
          followUps: data.followUps,
        },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(draft);
  }

  const last = messages.at(-1);
  const suggestions =
    last?.role === "assistant" && last.followUps?.length
      ? last.followUps
      : messages.length === 0
        ? STARTERS
        : [];

  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      className="card fixed inset-x-2 bottom-2 z-50 flex max-h-[85vh] flex-col tab:inset-x-auto tab:right-4 tab:w-[440px]"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line p-4">
        <div>
          <h2 id={headingId} className="t-label text-[20px]">
            Ask MedSupply
          </h2>
          <p className="text-base text-muted">
            Answers only from this {persona.role === "district" ? "district" : "facility"}&apos;s computed
            data · {actorLabel}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary min-h-12 px-3"
          onClick={close}
          aria-label="Close assistant"
        >
          ✕
        </button>
      </div>
      <div
        className="flex-1 overflow-y-auto p-4"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-busy={busy}
      >
        {messages.length === 0 ? (
          <p className="text-base text-muted">
            Ask about stockouts, a medicine or facility, transfers, orders or expiring stock.
          </p>
        ) : null}
        <ul className="flex flex-col gap-3">
          {messages.map((m, i) => (
            <li key={i} className={m.role === "user" ? "self-end" : "self-start"}>
              <div
                className={`rounded-[10px] p-3 text-base ${m.role === "user" ? "bg-ink text-paper" : "border border-line bg-wash"}`}
              >
                <span className="sr-only">{m.role === "user" ? "You said: " : "MedSupply answered: "}</span>
                {m.text}
              </div>
              {m.role === "assistant" ? (
                <p className="mt-1 text-base text-muted">
                  {m.source === "gemini"
                    ? "Gemini · grounded on engine facts"
                    : m.source === "guard"
                      ? "Safety guard"
                      : "Deterministic engine"}
                  {m.facts && m.facts.length ? ` · based on ${m.facts.slice(0, 4).join(", ")}` : ""}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
        {busy ? <p className="mt-3 text-base text-muted">Thinking…</p> : null}
        {error ? (
          <p className="mt-3 text-base text-red" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-2 px-4 pb-2" aria-label="Suggested questions" role="group">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              className="rounded-[10px] border border-ink px-3 py-2 text-left text-base hover:bg-wash"
              onClick={() => void ask(s)}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}
      <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-line p-4">
        <div className="flex flex-1 flex-col">
          <label htmlFor={inputId} className="t-label">
            Your question
          </label>
          <textarea
            id={inputId}
            ref={input}
            className="field min-h-12 resize-none"
            rows={2}
            maxLength={500}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(draft);
              }
            }}
          />
        </div>
        <button type="submit" className="btn-primary" disabled={busy || draft.trim() === ""}>
          Ask
        </button>
      </form>
    </div>
  );
}
