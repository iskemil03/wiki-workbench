// Small helpers for reading public data from the English Wikipedia Action API.
// All requests run in the browser; `origin=*` enables anonymous CORS.
//
// Being polite to Wikimedia's servers (https://www.mediawiki.org/wiki/API:Etiquette):
// - requests go out one at a time, never in parallel, with a short pause between them
// - `maxlag=5` makes the API refuse work when its database replicas are busy
// - identical requests are answered from an in-memory cache for 10 minutes
// - every request names this tool via the Api-User-Agent header
// - long result lists stop after a fixed number of pages and are marked partial

export const API = "https://en.wikipedia.org/w/api.php";
const USER_AGENT = "WikiWorkbench/0.1 (MIS325 student project; https://github.com/iskemil03/wiki-workbench)";
const PAUSE_MS = 250;
const CACHE_MS = 10 * 60 * 1000;

const cache = new Map<string, { at: number; data: unknown }>();
let queue: Promise<unknown> = Promise.resolve();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Runs `task` after every earlier queued request has finished.
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(() => sleep(PAUSE_MS), () => sleep(PAUSE_MS));
  return run;
}

export type Params = Record<string, string | number | undefined>;

export async function apiGet<T = unknown>(params: Params): Promise<T> {
  const url = new URL(API);
  const all: Params = { format: "json", formatversion: 2, origin: "*", maxlag: 5, ...params };
  for (const [k, v] of Object.entries(all)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  const key = url.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data as T;

  const data = await enqueue(async () => {
    const res = await fetch(key, { headers: { "Api-User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`Wikipedia API returned HTTP ${res.status}`);
    return res.json();
  });
  if (data.error?.code === "maxlag")
    throw new Error("Wikipedia's servers are busy right now. Please try again in a minute.");
  if (data.error) throw new Error(data.error.info ?? data.error.code);
  cache.set(key, { at: Date.now(), data });
  return data as T;
}

// Follows the API's `continue` token until there are no more results or
// `maxRequests` is reached. `partial` is true when results were cut short.
export async function apiList<T>(
  params: Params,
  listKey: string,
  maxRequests = 10,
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
