"use client";

import dynamic from "next/dynamic";

// Rendered only in the browser: it reads today's date and saved recent searches.
const StatsTool = dynamic(() => import("@/components/StatsTool"), {
  ssr: false,
  loading: () => <p className="muted">Loading…</p>,
});

export default function StatsPage() {
  return <StatsTool />;
}
