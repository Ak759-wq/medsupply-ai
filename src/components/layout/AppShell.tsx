"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useApp } from "@/components/state/AppState";
import { formatDate } from "@/lib/engine/util";
import { DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { Emblem } from "@/components/brand/Emblem";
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
      <header className="page-x border-b border-line bg-paper desk:px-10">
        <div className="flex items-center justify-between gap-4 py-3 desk:grid desk:grid-cols-[auto_1fr_auto]">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-accent no-underline"
            aria-label="MedSupply AI home"
          >
            <Emblem size={36} />
            <span className="whitespace-nowrap text-[20px] font-semibold leading-none tracking-tight text-ink">
              MedSupply AI
            </span>
          </Link>
          <nav id="primary-nav" aria-label="Primary" className="hidden min-w-0 desk:block">
            <ul className="flex flex-nowrap items-center justify-center gap-0">
              {NAV.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2.5 text-base transition-colors duration-200 ${
                        active ? "font-semibold text-accent" : "text-ink hover:text-accent"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              className="btn-primary hidden whitespace-nowrap tab:inline-flex"
              aria-haspopup="dialog"
              onClick={() => setAssistantOpen(true)}
            >
              Ask MedSupply
            </button>
            <button
              type="button"
              className="btn-secondary desk:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? "Close menu" : "Menu"}
            </button>
          </div>
        </div>
        {menuOpen ? (
          <nav id="mobile-nav" aria-label="Primary mobile" className="pb-4 desk:hidden">
            <ul className="flex flex-col gap-1">
              {NAV.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMenuOpen(false)}
                      className={`inline-flex min-h-12 items-center px-3 text-base ${
                        active ? "font-medium text-accent" : "text-ink"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
      </header>

      <div className="page-x flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line bg-wash py-2 text-base desk:px-10">
        <p role="status" className="min-w-0">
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
              <strong className="text-accent">What-if scenario active</strong>
              <button type="button" className="underline underline-offset-4" onClick={resetScenario}>
                Reset to baseline
              </button>
            </span>
          ) : null}
        </p>
        <PersonaSwitch />
      </div>

      <main id="main" tabIndex={-1} className="page-x min-h-[60vh] pb-32 outline-none">
        {children}
      </main>

      <footer className="mt-8 border-t border-line text-base text-muted">
        <div className="page-x py-10">
          <div className="flex items-center gap-3 text-accent">
            <Emblem size={36} />
            <span className="text-[20px] font-semibold text-ink">MedSupply AI</span>
          </div>
          <p className="mt-4 max-w-[70ch]">
            Prototype for PromptWars × TCU. All facilities, stock and consumption are simulated. Transfers and
            orders are proposals for authorised personnel; nothing is dispatched.
          </p>
        </div>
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
