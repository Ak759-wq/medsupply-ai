import type { Metadata } from "next";
import { Suspense } from "react";
import { StockoutsView } from "@/components/views/StockoutsView";

export const metadata: Metadata = { title: "Stockout risk" };

export default function Page() {
  return (
    <Suspense fallback={<p className="py-12">Loading stockout risks…</p>}>
      <StockoutsView />
    </Suspense>
  );
}
