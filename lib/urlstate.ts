import { currentWiki, DEFAULT_WIKI } from "@/lib/wiki";

// Keeps a tool's inputs in the page address (?user=...&from=...), so any
// search can be bookmarked or shared as a link. Nothing is stored on a server.

type Plain = Record<string, string | number | boolean>;

// Returns the defaults overridden by any matching values in the address, or
// null when the address has none of these keys.
export function readUrl<T extends Plain>(defaults: T): T | null {
  const params = new URLSearchParams(window.location.search);
  let found = false;
  const out: Plain = { ...defaults };
  for (const [k, def] of Object.entries(defaults)) {
    const v = params.get(k);
    if (v === null) continue;
    found = true;
    out[k] = typeof def === "number" ? Number(v) : typeof def === "boolean" ? v === "1" : v;
  }
  return found ? (out as T) : null;
}

// Replaces the address with the given values (empty values are left out).
export function writeUrl(values: Plain) {
  const params = new URLSearchParams();
  const wiki = currentWiki();
  if (wiki !== DEFAULT_WIKI) params.set("wiki", wiki);
  for (const [k, v] of Object.entries(values)) {
    if (v === "" || v === false) continue;
    params.set(k, typeof v === "boolean" ? "1" : String(v));
  }
  const qs = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
}
