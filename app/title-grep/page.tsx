"use client";

import dynamic from "next/dynamic";

// Rendered only in the browser: it reads saved recent searches.
const TitleGrepTool = dynamic(() => import("@/components/TitleGrepTool"), {
  ssr: false,
  loading: () => <p className="muted">Loading…</p>,
});

export default function TitleGrepPage() {
  return <TitleGrepTool />;
}
