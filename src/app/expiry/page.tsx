import type { Metadata } from "next";
import { ExpiryView } from "@/components/views/ExpiryView";

export const metadata: Metadata = { title: "Expiry intelligence" };

export default function Page() {
  return <ExpiryView />;
}
