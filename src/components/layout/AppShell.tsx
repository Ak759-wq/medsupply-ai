"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useApp } from "@/components/state/AppState";
import { formatDate } from "@/lib/engine/util";
import { DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { NAV } from "./nav";
import { PersonaSwitch } from "./PersonaSwitch";

// The assistant is not needed for first paint; load it on demand.
const AssistantPanel = dynamic(
  () => import("@/components/assistant/AssistantPanel").then((m) => m.AssistantPanel),
  {
    ssr: false,
  },
);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { dataset, scenario, resetScenario, persona, facility, importedName } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const whatIf = JSON.stringify(scenario) !== JSON.stringify(DEFAULT_SCENARIO);

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <header className="page-x border-b-2 border-ink bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <Link href="/" className="flex items-center gap-2 no-underline" aria-label="MedSupply AI home">
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="6" fill="#111212" />
              <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#36C5F0" />
            </svg>
            <span className="font-[family-name:var(--font-flux)] text-[32px] uppercase leading-none tracking-tight">
              MedSupply AI
            </span>
          </Link>
          <div className="flex flex-wrap items-end gap-4">
            <PersonaSwitch />
            <button
              type="button"
              className="btn-secondary desk:hidden"
              aria-expanded={menuOpen}
              aria-controls="primary-nav"
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? "Close menu" : "Menu"}
            </button>
          </div>
        </div>
        <nav
          id="primary-nav"
          aria-label="Primary"
          className={`${menuOpen ? "block" : "hidden"} pb-4 desk:block`}
        >
          <ul className="flex flex-col gap-1 desk:flex-row desk:flex-wrap desk:gap-2">
            {NAV.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`t-label inline-flex min-h-12 items-center rounded-[10px] px-4 transition-colors duration-200 ${
                      active ? "bg-ink text-paper" : "text-ink hover:bg-wash"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>

      <div className="page-x border-b border-line bg-wash py-2 text-base" role="status">
        <span className="font-medium">
          {importedName ? `Imported stock (${importedName})` : dataset.name}
        </span>
        <span className="text-muted">
          {" "}
          · data as of {formatDate(dataset.asOfDate)} · simulated, not for clinical use
        </span>
        {persona.role === "pharmacist" ? (
          <span className="text-muted"> · viewing {facility(persona.facilityId)?.name}</span>
        ) : null}
        {whatIf ? (
          <span className="ml-2 inline-flex flex-wrap items-center gap-2">
            <strong className="text-blue">What-if scenario active</strong>
            <button type="button" className="underline underline-offset-4" onClick={resetScenario}>
              Reset to baseline
            </button>
          </span>
        ) : null}
      </div>

      <main id="main" tabIndex={-1} className="page-x min-h-[60vh] pb-32 outline-none">
        {children}
      </main>

      <footer className="page-x border-t-2 border-ink py-8 text-base text-muted">
        <p>
          MedSupply AI — prototype for PromptWars × TCU. All facilities, stock and consumption are simulated.
          Transfers and orders are proposals for authorised personnel; nothing is dispatched.
        </p>
      </footer>

      {!assistantOpen ? (
        <button
          id="assistant-launcher"
          type="button"
          className="btn-primary fixed bottom-4 right-4 z-40 shadow-[var(--shadow-nudge)]"
          aria-haspopup="dialog"
          aria-expanded={false}
          onClick={() => setAssistantOpen(true)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 4h14v9H8l-4 3v-3H3z" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          Ask MedSupply
        </button>
      ) : null}
      {assistantOpen ? <AssistantPanel onClose={() => setAssistantOpen(false)} /> : null}
    </>
  );
}
