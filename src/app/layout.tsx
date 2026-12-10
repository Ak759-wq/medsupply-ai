import type { Metadata, Viewport } from "next";
import { Anton, DM_Mono, Inter, Just_Me_Again_Down_Here } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { AppStateProvider } from "@/components/state/AppState";
import "./globals.css";

// Flux Variable stand-in: Anton is a free (OFL) heavy condensed display face on Google Fonts.
const flux = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton", display: "swap" });
// "Inter Display" = Inter with its optical-size axis, rendered at opsz 32 for headings/labels.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter", display: "swap" });
const hand = Just_Me_Again_Down_Here({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-hand-raw",
  display: "swap",
});
const mono = DM_Mono({ subsets: ["latin"], weight: "500", variable: "--font-dm-mono", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "MedSupply AI — stop medicine stockouts before they happen",
    template: "%s · MedSupply AI",
  },
  description:
    "Medicine supply intelligence for district health systems: stockout prediction, expiry intelligence, redistribution, procurement planning and AI decision briefs.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading headers makes every page dynamic so the per-request CSP nonce is applied.
  await headers();
  return (
    <html lang="en-IN" className={`${flux.variable} ${inter.variable} ${hand.variable} ${mono.variable}`}>
      <body>
        <AppStateProvider>
          <AppShell>{children}</AppShell>
        </AppStateProvider>
      </body>
    </html>
  );
}
