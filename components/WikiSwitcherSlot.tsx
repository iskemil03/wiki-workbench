"use client";

import dynamic from "next/dynamic";

// Browser-only: the choice lives in localStorage and the page address.
const WikiSwitcher = dynamic(() => import("@/components/WikiSwitcher"), { ssr: false });

export default function WikiSwitcherSlot() {
  return <WikiSwitcher />;
}
