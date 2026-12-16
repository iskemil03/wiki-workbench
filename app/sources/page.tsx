"use client";

import dynamic from "next/dynamic";

// Rendered only in the browser: it parses article HTML and reads saved recent searches.
const SourceFinderTool = dynamic(() => import("@/components/SourceFinderTool"), {
  ssr: false,
  loading: () => <p className="muted">Loading…</p>,
});

export default function SourcesPage() {
  return <SourceFinderTool />;
}
