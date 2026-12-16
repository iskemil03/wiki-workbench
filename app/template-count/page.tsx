"use client";

import dynamic from "next/dynamic";

// Rendered only in the browser: it reads saved recent searches.
const TemplateCountTool = dynamic(() => import("@/components/TemplateCountTool"), {
  ssr: false,
  loading: () => <p className="muted">Loading…</p>,
});

export default function TemplateCountPage() {
  return <TemplateCountTool />;
}
