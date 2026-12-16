// Small helpers for reading public data from the English Wikipedia Action API.
// All requests run in the browser; `origin=*` enables anonymous CORS.

export const API = "https://en.wikipedia.org/w/api.php";

export type Params = Record<string, string | number | undefined>;

export async function apiGet<T = unknown>(params: Params): Promise<T> {
  const url = new URL(API);
  const all: Params = { format: "json", formatversion: 2, origin: "*", ...params };
  for (const [k, v] of Object.entries(all)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`Wikipedia API returned HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.info ?? data.error.code);
  return data as T;
}

// Follows the API's `continue` token until there are no more results or
// `maxRequests` is reached. `partial` is true when results were cut short.
export async function apiList<T>(
  params: Params,
  listKey: string,
  maxRequests = 20,
): Promise<{ items: T[]; partial: boolean }> {
  const items: T[] = [];
  let cont: Params = {};
  for (let i = 0; i < maxRequests; i++) {
    const data = await apiGet<{
      query?: Record<string, T[]>;
      continue?: Params;
    }>({ action: "query", ...params, ...cont });
    items.push(...(data.query?.[listKey] ?? []));
    if (!data.continue) return { items, partial: false };
    cont = data.continue;
  }
  return { items, partial: true };
}

export const NAMESPACES: Record<number, string> = {
  0: "Article",
  1: "Talk",
  2: "User",
  3: "User talk",
  4: "Wikipedia",
  5: "Wikipedia talk",
  6: "File",
  7: "File talk",
  8: "MediaWiki",
  9: "MediaWiki talk",
  10: "Template",
  11: "Template talk",
  12: "Help",
  13: "Help talk",
  14: "Category",
  15: "Category talk",
  100: "Portal",
  101: "Portal talk",
  118: "Draft",
  119: "Draft talk",
  828: "Module",
  829: "Module talk",
};

export function nsName(ns: number): string {
  return NAMESPACES[ns] ?? `Namespace ${ns}`;
}

export function wikiLink(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}
