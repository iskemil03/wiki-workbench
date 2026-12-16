"use client";

import { useEffect, useState } from "react";
import { apiGet, wikiLink } from "@/lib/wiki";
import { clearRecent, loadRecent, saveRecent } from "@/lib/storage";
import { downloadCsv } from "@/lib/csv";
import { extractCitations, type Citation } from "@/lib/citations";
import ExampleButton from "@/components/ExampleButton";
import Sparkline, { toDays, totalViews, type DayValue } from "@/components/Sparkline";
import Hint from "@/components/Hint";
import CopyLinkButton from "@/components/CopyLinkButton";
import { readUrl, writeUrl } from "@/lib/urlstate";

type Query = { titles: string };
type Filter = "shared" | "unique" | "all";
type Article = { title: string; count: number; views?: DayValue[] };
type Source = Citation & { in: Set<string> };

const RECENT_KEY = "ww-sources-recent";
const EXAMPLE: Query = { titles: "Apollo 11\nApollo 12\nNeil Armstrong" };

export default function SourceFinderTool() {
  const [fromUrl] = useState(() => {
    const u = readUrl({ articles: "" });
    return u ? { titles: u.articles.split("|").join("\n") } : null;
  });
  const [q, setQ] = useState<Query>(() => fromUrl ?? { titles: "" });
  const [recent, setRecent] = useState<Query[]>(() => loadRecent<Query>(RECENT_KEY));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [filter, setFilter] = useState<Filter>("shared");

  async function run(query: Query) {
    setError("");
    setArticles(null);
    const titles = [...new Set(query.titles.split("\n").map((t) => t.trim()).filter(Boolean))];
    if (titles.length < 2 || titles.length > 5) return setError("Enter between two and five article titles, one per line.");
    setLoading(true);
    try {
      const arts: Article[] = [];
      const all = new Map<string, Source>();
      for (const t of titles) {
        const data = await apiGet<{ parse?: { title: string; text: string } }>({
          action: "parse",
          page: t,
          prop: "text",
          redirects: 1,
          disableeditsection: 1,
          disabletoc: 1,
        });
        if (!data.parse) throw new Error(`Could not load "${t}".`);
        const title = data.parse.title;
        if (arts.some((a) => a.title === title)) throw new Error(`"${t}" is the same article as "${title}".`);
        const cites = extractCitations(data.parse.text);
        arts.push({ title, count: cites.length });
        for (const c of cites) {
          const s = all.get(c.key) ?? { ...c, in: new Set<string>() };
          s.in.add(title);
          all.set(c.key, s);
        }
      }
      // One extra request: 30 days of readers for all the articles at once.
      const pv = await apiGet<{ query?: { pages?: { title: string; pageviews?: Record<string, number | null> }[] } }>({
        action: "query",
        titles: arts.map((a) => a.title).join("|"),
        prop: "pageviews",
        pvipdays: 30,
      });
      for (const p of pv.query?.pages ?? []) {
        const a = arts.find((x) => x.title === p.title);
        if (a) a.views = toDays(p.pageviews);
      }
      setArticles(arts);
      setSources([...all.values()].sort((a, b) => b.in.size - a.in.size || a.label.localeCompare(b.label)));
      setFilter("shared");
      setRecent(saveRecent(RECENT_KEY, query));
      writeUrl({ articles: titles.join("|") });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Runs once, when the page was opened from a shared link.
    if (!(fromUrl?.titles)) return;
    const t = setTimeout(() => run(fromUrl!), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shared = sources.filter((s) => s.in.size > 1);
  const domains = topDomains(sources, articles?.length ?? 0);
  const shown = filter === "shared" ? shared : filter === "unique" ? sources.filter((s) => s.in.size === 1) : sources;

  return (
    <section>
      <h1>Shared Source Finder</h1>
      <p className="muted">
        Compares the citations in two to five articles and shows which sources they share. Sources are matched by DOI,
        then ISBN, then web address (archived copies count as the original).
      </p>
      <Hint anchor="sources">
        paste a few related articles to see which books, papers and websites they cite in common, and which sources only one of them uses.
      </Hint>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
      >
        <label className="wide">
          Article titles, one per line (2 to 5)
          <textarea rows={5} value={q.titles} onChange={(e) => setQ({ titles: e.target.value })} placeholder={"Apollo 11\nApollo 12"} />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "Comparing…" : "Compare sources"}
        </button>
        <ExampleButton
          onClick={() => {
            setQ(EXAMPLE);
            run(EXAMPLE);
          }}
        />
      </form>

      {recent.length > 0 && (
        <div className="recent">
          <span className="muted">Recent:</span>
          {recent.map((r) => (
            <button
              key={r.titles}
              className="chip"
              onClick={() => {
                setQ(r);
                run(r);
              }}
            >
              {r.titles.split("\n").filter(Boolean).join(" · ")}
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

      {articles && (
        <>
          <CopyLinkButton />
          <div className="stats">
            <button className={`stat ${filter === "shared" ? "active" : ""}`} onClick={() => setFilter("shared")}>
              <span className="stat-value">{shared.length}</span>
              <span className="stat-label">Shared sources</span>
            </button>
            <button className={`stat ${filter === "unique" ? "active" : ""}`} onClick={() => setFilter("unique")}>
              <span className="stat-value">{sources.length - shared.length}</span>
              <span className="stat-label">In only one article</span>
            </button>
            <button className={`stat ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
              <span className="stat-value">{sources.length}</span>
              <span className="stat-label">All sources</span>
            </button>
          </div>
          {domains.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h2>Websites cited by more than one article</h2>
                <a className="handoff" href={`/listener?add=${encodeURIComponent(articles.map((a) => a.title).join("|"))}`}>
                  Watch these articles in the Listener →
                </a>
              </div>
              <p className="muted">
                Even when articles cite different pages, they often lean on the same outlets. Counted per website,
                across all web citations.
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Website</th>
                    {articles.map((a) => (
                      <th key={a.title} className="num">
                        {a.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {domains.map((d) => (
                    <tr key={d.domain}>
                      <td>{d.domain}</td>
                      {articles.map((a) => (
                        <td key={a.title} className="num">
                          {d.per.get(a.title) || ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="panel">
            <div className="panel-head">
              <h2>{shown.length} sources</h2>
              <button
                className="chip"
                disabled={shown.length === 0}
                onClick={() =>
                  downloadCsv(`shared-sources-${filter}.csv`, [
                    ["source", "type", "link", ...articles.map((a) => a.title)],
                    ...shown.map((s) => [s.label, s.kind, s.url, ...articles.map((a) => (s.in.has(a.title) ? "yes" : ""))]),
                  ])
                }
              >
                Export CSV
              </button>
            </div>
            {shown.length === 0 ? (
              <p className="muted">No sources in this group.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Source</th>
                    {articles.map((a) => (
                      <th key={a.title} className="center">
                        <a href={wikiLink(a.title)} target="_blank" rel="noreferrer">
                          {a.title}
                        </a>
                        <br />
                        <span className="muted">{a.count} cited</span>
                        {a.views && a.views.length > 0 && (
                          <span className="th-spark" title={`${totalViews(a.views).toLocaleString()} views in the last 30 days`}>
                            <Sparkline data={a.views} height={18} label={`Daily views of ${a.title}, last 30 days`} />
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, 500).map((s) => (
                    <tr key={s.key}>
                      <td>
                        <a href={s.url} target="_blank" rel="noreferrer">
                          {s.label || s.url}
                        </a>{" "}
                        <span className="badge">{s.kind}</span>
                      </td>
                      {articles.map((a) => (
                        <td key={a.title} className="center good">
                          {s.in.has(a.title) ? "✓" : ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {shown.length > 500 && <p className="muted">Showing the first 500. The CSV has all of them.</p>}
          </div>
        </>
      )}
    </section>
  );
}

// Websites (by host name) that more than one article cites, with citation counts per article.
function topDomains(sources: Source[], articleCount: number) {
  if (articleCount < 2) return [];
  const by = new Map<string, Map<string, number>>();
  for (const s of sources) {
    if (s.kind !== "URL") continue;
    const domain = s.key.slice(4).split("/")[0];
    const per = by.get(domain) ?? new Map<string, number>();
    for (const t of s.in) per.set(t, (per.get(t) ?? 0) + 1);
    by.set(domain, per);
  }
  return [...by.entries()]
    .filter(([, per]) => per.size > 1)
    .map(([domain, per]) => ({ domain, per, total: [...per.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.per.size - a.per.size || b.total - a.total)
    .slice(0, 10);
}
