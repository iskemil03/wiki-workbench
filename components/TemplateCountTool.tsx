"use client";

import { useEffect, useState } from "react";
import { apiGet, apiList, NAMESPACES, wikiLink } from "@/lib/wiki";
import { clearRecent, loadRecent, saveRecent } from "@/lib/storage";
import { downloadCsv } from "@/lib/csv";
import ExampleButton from "@/components/ExampleButton";
import Hint from "@/components/Hint";
import CopyLinkButton from "@/components/CopyLinkButton";
import { readUrl, writeUrl } from "@/lib/urlstate";

type Query = { a: string; b: string; mode: "namespace" | "list"; ns: number; list: string };
type Group = "both" | "onlyA" | "onlyB" | "allA" | "allB";
type Result = { a: string; b: string; pagesA: Set<string>; pagesB: Set<string>; partial: boolean; checked?: number };

const RECENT_KEY = "ww-templatecount-recent";
const EXAMPLE: Query = {
  a: "Infobox settlement",
  b: "Coord",
  mode: "list",
  ns: 0,
  list: "Paris\nLyon\nReykjavík\nSeattle\nSpokane, Washington\nPullman, Washington\nEiffel Tower\nMount Rainier",
};
const MAX_LIST = 250; // pasted titles per lookup, to keep requests few

function templateTitle(name: string) {
  const t = name.trim().replace(/^\{\{|\}\}$/g, "").replace(/_/g, " ").replace(/^template:/i, "");
  return t ? `Template:${t.charAt(0).toUpperCase()}${t.slice(1)}` : "";
}

async function pagesInNamespace(template: string, ns: number) {
  const { items, partial } = await apiList<{ title: string }>(
    { list: "embeddedin", eititle: template, einamespace: ns, eilimit: "max" },
    "embeddedin",
  );
  return { pages: new Set(items.map((p) => p.title)), partial };
}

// For a pasted list: asks which of the listed pages use either template, 50 titles per request.
async function pagesFromList(titles: string[], templates: string[]) {
  const found = new Map<string, Set<string>>(templates.map((t) => [t, new Set<string>()]));
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    let cont: Record<string, string> = {};
    for (;;) {
      const data = await apiGet<{
        query?: {
          normalized?: { from: string; to: string }[];
          redirects?: { from: string; to: string }[];
          pages?: { title: string; templates?: { title: string }[] }[];
        };
        continue?: Record<string, string>;
      }>({
        action: "query",
        titles: batch.join("|"),
        prop: "templates",
        tltemplates: templates.join("|"),
        tllimit: "max",
        redirects: 1,
        ...cont,
      });
      // The wiki may answer with a translated namespace ("Vorlage:Coord"), so match on the name after the colon.
      const bare = (t: string) => t.slice(t.indexOf(":") + 1);
      for (const p of data.query?.pages ?? [])
        for (const t of p.templates ?? [])
          for (const [want, set] of found) if (bare(want) === bare(t.title)) set.add(p.title);
      if (!data.continue) break;
      cont = data.continue;
    }
  }
  return found;
}

export default function TemplateCountTool() {
  const [fromUrl] = useState(() => readUrl<Query>({ a: "", b: "", mode: "namespace", ns: 0, list: "" }));
  const [q, setQ] = useState<Query>(() => fromUrl ?? { a: "", b: "", mode: "namespace", ns: 0, list: "" });
  const [recent, setRecent] = useState<Query[]>(() => loadRecent<Query>(RECENT_KEY));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [group, setGroup] = useState<Group>("both");

  async function run(query: Query) {
    setError("");
    setResult(null);
    const a = templateTitle(query.a);
    const b = templateTitle(query.b);
    if (!a) return setError("Enter at least one template name.");
    if (a === b) return setError("The two templates are the same.");
    const templates = b ? [a, b] : [a];
    let titles: string[] = [];
    if (query.mode === "list") {
      titles = [...new Set(query.list.split("\n").map((t) => t.trim().replace(/_/g, " ")).filter(Boolean))];
      if (titles.length === 0) return setError("Paste at least one article title, one per line.");
      if (titles.length > MAX_LIST) return setError(`Paste at most ${MAX_LIST} titles at a time.`);
    }
    setLoading(true);
    try {
      let res: Result;
      if (query.mode === "namespace") {
        const ra = await pagesInNamespace(a, query.ns);
        const rb = b ? await pagesInNamespace(b, query.ns) : { pages: new Set<string>(), partial: false };
        res = { a, b, pagesA: ra.pages, pagesB: rb.pages, partial: ra.partial || rb.partial };
      } else {
        const found = await pagesFromList(titles, templates);
        res = { a, b, pagesA: found.get(a)!, pagesB: (b && found.get(b)) || new Set(), partial: false, checked: titles.length };
      }
      setResult(res);
      setGroup(b ? "both" : "allA");
      setRecent(saveRecent(RECENT_KEY, query));
      writeUrl(query.mode === "namespace" ? { a: query.a, b: query.b, ns: query.ns } : { a: query.a, b: query.b, mode: "list", list: query.list });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Runs once, when the page was opened from a shared link.
    if (!(fromUrl?.a)) return;
    const t = setTimeout(() => run(fromUrl!), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups = result ? makeGroups(result) : null;
  const shown = groups ? [...groups[group]].sort() : [];
  const short = (t: string) => t.replace(/^Template:/, "");

  return (
    <section>
      <h1>TemplateCount</h1>
      <p className="muted">
        Counts the pages that use a template. With two templates, it shows which pages use both and which use only one.
      </p>
      <Hint anchor="template-count">
        a template is a reusable box or snippet, like the info box on the right of many articles. This shows which pages use one template, the other, or both, so you can plan a cleanup.
      </Hint>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
      >
        <label>
          Template A
          <input value={q.a} onChange={(e) => setQ({ ...q, a: e.target.value })} placeholder="e.g. Infobox settlement" />
        </label>
        <label>
          Template B (optional)
          <input value={q.b} onChange={(e) => setQ({ ...q, b: e.target.value })} placeholder="e.g. Coord" />
        </label>
        <label>
          Search in
          <select value={q.mode} onChange={(e) => setQ({ ...q, mode: e.target.value as Query["mode"] })}>
            <option value="namespace">A namespace</option>
            <option value="list">A list of pages I paste</option>
          </select>
        </label>
        {q.mode === "namespace" && (
          <label>
            Namespace
            <select value={q.ns} onChange={(e) => setQ({ ...q, ns: Number(e.target.value) })}>
              {Object.entries(NAMESPACES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" disabled={loading}>
          {loading ? "Counting…" : "Count"}
        </button>
        <ExampleButton
          onClick={() => {
            setQ(EXAMPLE);
            run(EXAMPLE);
          }}
        />
        {q.mode === "list" && (
          <label className="wide">
            Page titles, one per line (up to {MAX_LIST})
            <textarea rows={6} value={q.list} onChange={(e) => setQ({ ...q, list: e.target.value })} placeholder={"Paris\nLyon\nMarseille"} />
          </label>
        )}
      </form>

      {recent.length > 0 && (
        <div className="recent">
          <span className="muted">Recent:</span>
          {recent.map((r) => (
            <button
              key={JSON.stringify(r)}
              className="chip"
              onClick={() => {
                setQ(r);
                run(r);
              }}
            >
              {r.a}
              {r.b && ` + ${r.b}`} · {r.mode === "namespace" ? NAMESPACES[r.ns] : "pasted list"}
            </button>
          ))}
          <button
            className="link"
            onClick={() => {
              clearRecent(RECENT_KEY);
              setRecent([]);
            }}
          >
            Clear
          </button>
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {result && groups && (
        <>
          {result.partial && (
            <p className="warn">
              Partial results: at least one template is used on more pages than the app loads at once (5,000), so counts are
              minimums and the overlap may be incomplete. Try a pasted list for an exact answer.
            </p>
          )}
          <CopyLinkButton />
          {result.checked !== undefined && <p className="muted">Checked {result.checked} pasted titles.</p>}
          <div className="stats">
            {result.b && <Stat label="Use both" value={groups.both.size} active={group === "both"} onClick={() => setGroup("both")} />}
            {result.b && <Stat label={`Only ${short(result.a)}`} value={groups.onlyA.size} active={group === "onlyA"} onClick={() => setGroup("onlyA")} />}
            {result.b && <Stat label={`Only ${short(result.b)}`} value={groups.onlyB.size} active={group === "onlyB"} onClick={() => setGroup("onlyB")} />}
            <Stat label={`All using ${short(result.a)}`} value={groups.allA.size} active={group === "allA"} onClick={() => setGroup("allA")} />
            {result.b && <Stat label={`All using ${short(result.b)}`} value={groups.allB.size} active={group === "allB"} onClick={() => setGroup("allB")} />}
          </div>
          <div className="panel">
            <div className="panel-head">
              <h2>{shown.length.toLocaleString()} pages</h2>
              {shown.length > 0 && (
                <span className="handoffs">
                  <a className="handoff" href={`/listener?add=${encodeURIComponent(shown.slice(0, 10).join("|"))}`}>
                    Watch {Math.min(10, shown.length)} in the Listener →
                  </a>
                  {shown.length >= 2 && (
                    <a className="handoff" href={`/sources?articles=${encodeURIComponent(shown.slice(0, 5).join("|"))}`}>
                      Compare sources of {Math.min(5, shown.length)} →
                    </a>
                  )}
                </span>
              )}
              <button
                className="chip"
                disabled={shown.length === 0}
                onClick={() => downloadCsv(`templatecount-${group}.csv`, [["title", "url"], ...shown.map((t) => [t, wikiLink(t)])])}
              >
                Export CSV
              </button>
            </div>
            {shown.length === 0 ? (
              <p className="muted">No pages in this group.</p>
            ) : (
              <ul className="pagelist">
                {shown.slice(0, 500).map((t) => (
                  <li key={t}>
                    <a href={wikiLink(t)} target="_blank" rel="noreferrer">
                      {t}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {shown.length > 500 && <p className="muted">Showing the first 500. The CSV has all {shown.length.toLocaleString()}.</p>}
          </div>
        </>
      )}
    </section>
  );
}

function makeGroups(r: Result): Record<Group, Set<string>> {
  const both = new Set([...r.pagesA].filter((p) => r.pagesB.has(p)));
  return {
    both,
    onlyA: new Set([...r.pagesA].filter((p) => !both.has(p))),
    onlyB: new Set([...r.pagesB].filter((p) => !both.has(p))),
    allA: r.pagesA,
    allB: r.pagesB,
  };
}

function Stat({ label, value, active, onClick }: { label: string; value: number; active: boolean; onClick: () => void }) {
  return (
    <button className={`stat ${active ? "active" : ""}`} onClick={onClick}>
      <span className="stat-value">{value.toLocaleString()}</span>
      <span className="stat-label">{label}</span>
    </button>
  );
}
