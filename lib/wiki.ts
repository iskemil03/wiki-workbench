// Small helpers for reading public data from a Wikimedia wiki's Action API.
// The wiki defaults to English Wikipedia and can be switched in the header.
// All requests run in the browser; `origin=*` enables anonymous CORS.
//
// Being polite to Wikimedia's servers (https://www.mediawiki.org/wiki/API:Etiquette):
// - requests go out one at a time, never in parallel, with a short pause between them
// - `maxlag=5` makes the API refuse work when its database replicas are busy
// - identical requests are answered from an in-memory cache for 10 minutes
// - every request names this tool via the Api-User-Agent header
// - long result lists stop after a fixed number of pages and are marked partial

export const DEFAULT_WIKI = "en.wikipedia.org";
const WIKI_KEY = "ww-wiki";

// Only Wikimedia-hosted wikis: they allow anonymous browser requests (origin=*).
const WIKIMEDIA_HOST =
  /^([a-z0-9-]+\.)?(wikipedia|wiktionary|wikibooks|wikinews|wikiquote|wikisource|wikiversity|wikivoyage)\.org$|^(commons|meta|species)\.wikimedia\.org$|^www\.mediawiki\.org$/;

export function isWikimediaHost(host: string) {
  return WIKIMEDIA_HOST.test(host);
}

// The wiki in use: a ?wiki= link wins, then the saved choice, then English Wikipedia.
export function currentWiki(): string {
  if (typeof window === "undefined") return DEFAULT_WIKI;
  const fromUrl = new URLSearchParams(window.location.search).get("wiki");
  if (fromUrl && isWikimediaHost(fromUrl)) return fromUrl;
  const saved = localStorage.getItem(WIKI_KEY);
  return saved && isWikimediaHost(saved) ? saved : DEFAULT_WIKI;
}

export function setWiki(host: string) {
  if (host === DEFAULT_WIKI) localStorage.removeItem(WIKI_KEY);
  else localStorage.setItem(WIKI_KEY, host);
}

const apiUrl = () => `https://${currentWiki()}/w/api.php`;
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
  const url = new URL(apiUrl());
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
  return `https://${currentWiki()}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}

export function diffUrl(from: number, to: number) {
  return `https://${currentWiki()}/w/index.php?diff=${to}&oldid=${from}`;
}

// Removes the namespace prefix ("Template:", or a translated one like "Vorlage:").
export function stripNs(title: string, ns: number) {
  return ns === 0 ? title : title.slice(title.indexOf(":") + 1);
}

export const WIKIS: { host: string; label: string }[] = [
  { host: "en.wikipedia.org", label: "English Wikipedia" },
  { host: "de.wikipedia.org", label: "German Wikipedia" },
  { host: "fr.wikipedia.org", label: "French Wikipedia" },
  { host: "es.wikipedia.org", label: "Spanish Wikipedia" },
  { host: "it.wikipedia.org", label: "Italian Wikipedia" },
  { host: "pt.wikipedia.org", label: "Portuguese Wikipedia" },
  { host: "ru.wikipedia.org", label: "Russian Wikipedia" },
  { host: "ja.wikipedia.org", label: "Japanese Wikipedia" },
  { host: "zh.wikipedia.org", label: "Chinese Wikipedia" },
  { host: "simple.wikipedia.org", label: "Simple English Wikipedia" },
  { host: "en.wiktionary.org", label: "English Wiktionary" },
  { host: "en.wikivoyage.org", label: "English Wikivoyage" },
  { host: "commons.wikimedia.org", label: "Wikimedia Commons" },
  { host: "meta.wikimedia.org", label: "Meta-Wiki" },
  { host: "www.mediawiki.org", label: "MediaWiki.org" },
];
