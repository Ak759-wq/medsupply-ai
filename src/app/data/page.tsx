import type { Metadata } from "next";
import { DataView } from "@/components/views/DataView";

export const metadata: Metadata = { title: "Data and import" };

export default function Page() {
  return <DataView />;
}
