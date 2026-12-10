import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Poppins } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { AppStateProvider } from "@/components/state/AppState";
import "./globals.css";

// Heritage Grove type: an elegant serif for the wordmark and headings, a geometric sans for body.
const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-cormorant",
  display: "swap",
});
const sans = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "MedSupply AI — stop medicine stockouts before they happen",
    template: "%s · MedSupply AI",
  },
  description:
    "Medicine supply intelligence for district health systems: stockout prediction, expiry intelligence, redistribution, procurement planning and AI decision briefs.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#EEECE7", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading headers makes every page dynamic so the per-request CSP nonce is applied.
  await headers();
  return (
    <html lang="en-IN" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <AppStateProvider>
          <AppShell>{children}</AppShell>
        </AppStateProvider>
      </body>
    </html>
  );
}
