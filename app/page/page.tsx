"use client";

import dynamic from "next/dynamic";

// Rendered only in the browser: it reads saved recent searches and the chosen wiki.
const PageInspectorTool = dynamic(() => import("@/components/PageInspectorTool"), {
  ssr: false,
  loading: () => <p className="muted">Loading…</p>,
});

export default function PageInspectorPage() {
  return <PageInspectorTool />;
}
