import type { Metadata } from "next";
import { TransfersView } from "@/components/views/TransfersView";

export const metadata: Metadata = { title: "Redistribution proposals" };

export default function Page() {
  return <TransfersView />;
}
