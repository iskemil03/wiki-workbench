"use client";

import dynamic from "next/dynamic";

// Rendered only in the browser: it opens a live connection and reads saved settings.
const ListenerTool = dynamic(() => import("@/components/ListenerTool"), {
  ssr: false,
  loading: () => <p className="muted">Loading…</p>,
});

export default function ListenerPage() {
  return <ListenerTool />;
}
