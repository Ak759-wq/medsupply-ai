import type { Metadata } from "next";
import { SimulatorView } from "@/components/views/SimulatorView";

export const metadata: Metadata = { title: "What-if simulator" };

export default function Page() {
  return <SimulatorView />;
}
