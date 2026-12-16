"use client";

import { useEffect, useState } from "react";
import { apiGet, currentWiki, diffUrl, wikiLink } from "@/lib/wiki";
import { findRestores, formatDuration, plainComment, type Restore, type Rev } from "@/lib/reverts";
import { clearRecent, loadRecent, saveRecent } from "@/lib/storage";
import { readUrl, writeUrl } from "@/lib/urlstate";
import ExampleButton from "@/components/ExampleButton";
import CopyLinkButton from "@/components/CopyLinkButton";
import Hint from "@/components/Hint";
import Sparkline, { toDays, totalViews, type DayValue } from "@/components/Sparkline";

const RECENT_KEY = "ww-page-recent";
const LIMIT = 500; // latest revisions analysed (one request)

type Protection = { type: string; level: string; expiry: string };
type LogEntry = { timestamp: string; user?: string; action: string; comment?: string; params?: { description?: string } };
type Editor = { user: string; edits: number; bytes: number; last: string };

type Result = {
  title: string;
  created?: Rev;
  revs: Rev[]; // oldest first
  protection: Protection[];
  views: DayValue[];
  log: LogEntry[];
  restores: Restore[];
  editors: Editor[];
  anonShare: number;
  partial: boolean;
  spanDays: number;
};

// IPv4, IPv6, or a temporary account name (~2025-12345-67).
const ANON = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:]+:[0-9a-f:]*|~\d{4}-.+)$/i;

function fmtDay(ts?: string) {
  return ts ? new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Unknown";
}

function describeLevel(p: Protection[]) {
  const edit = p.find((x) => x.type === "edit");
  if (!edit) return "Not protected";
  const names: Record<string, string> = {
    autoconfirmed: "Semi-protected",
    extendedconfirmed: "Extended-confirmed",
    templateeditor: "Template-protected",
    sysop: "Fully protected",
  };
  return `${names[edit.level] ?? edit.level}${edit.expiry === "infinity" ? " (indefinite)" : ` until ${edit.expiry.slice(0, 10)}`}`;
}

async function inspect(input: string): Promise<Result> {
  const data = await apiGet<{
    query?: {
      pages?: {
        title: string;
        missing?: boolean;
        invalid?: boolean;
        protection?: Protection[];
        revisions?: Rev[];
        pageviews?: Record<string, number | null>;
      }[];
    };
    continue?: unknown;
  }>({
    action: "query",
    titles: input,
    redirects: 1,
    prop: "info|revisions|pageviews",
    inprop: "protection",
    rvprop: "ids|timestamp|user|size|sha1|comment",
    rvlimit: LIMIT,
    pvipdays: 60,
  });
  const page = data.query?.pages?.[0];
  if (!page || page.missing || page.invalid) throw new Error(`"${input}" does not exist on ${currentWiki()}.`);
  const title = page.title;
  const revs = [...(page.revisions ?? [])].reverse();

  const first = await apiGet<{ query?: { pages?: { revisions?: Rev[] }[] } }>({
    action: "query",
    titles: title,
    prop: "revisions",
    rvdir: "newer",
    rvlimit: 1,
    rvprop: "ids|timestamp|user",
  });
  const log = await apiGet<{ query?: { logevents?: LogEntry[] } }>({
    action: "query",
    list: "logevents",
    letype: "protect",
    letitle: title,
    lelimit: 20,
    leprop: "user|timestamp|comment|details|type",
  });

  // Editors in the analysed revisions, with net bytes added.
  const by = new Map<string, Editor>();
  revs.forEach((r, i) => {
    const user = r.user ?? "(hidden)";
    const e = by.get(user) ?? { user, edits: 0, bytes: 0, last: r.timestamp };
    e.edits++;
    if (i > 0 && r.size !== undefined && revs[i - 1].size !== undefined) e.bytes += r.size - revs[i - 1].size!;
    e.last = r.timestamp;
    by.set(user, e);
  });
  const editors = [...by.values()].sort((a, b) => b.edits - a.edits);
  const anon = revs.filter((r) => r.user && ANON.test(r.user)).length;

  return {
    title,
    created: first.query?.pages?.[0]?.revisions?.[0],
    revs,
    protection: page.protection ?? [],
    views: toDays(page.pageviews),
    log: log.query?.logevents ?? [],
    restores: findRestores(title, revs).reverse(),
    editors,
    anonShare: revs.length ? anon / revs.length : 0,
    partial: revs.length >= LIMIT,
    spanDays: revs.length ? (Date.now() - Date.parse(revs[0].timestamp)) / 86400000 : 0,
  };
}

export default function PageInspectorTool() {
  const [fromUrl] = useState(() => readUrl({ title: "" }));
  const [input, setInput] = useState(fromUrl?.title ?? "");
  const [recent, setRecent] = useState<string[]>(() => loadRecent<string>(RECENT_KEY));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [r, setR] = useState<Result | null>(null);

  async function run(title: string) {
    setError("");
    setR(null);
    if (!title.trim()) return setError("Enter a page title.");
    setLoading(true);
    try {
      const res = await inspect(title.trim());
      setR(res);
      setRecent(saveRecent(RECENT_KEY, res.title));
      writeUrl({ title: res.title });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Runs once, when the page was opened from a shared link.
    if (!fromUrl?.title) return;
    const t = setTimeout(() => run(fromUrl.title), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const spanDays = r?.spanDays ?? 0;
  const delays = r ? r.restores.map((x) => x.delayMs).sort((a, b) => a - b) : [];
  const median = delays.length ? delays[Math.floor(delays.length / 2)] : null;
  const views = r ? totalViews(r.views) : 0;

  return (
    <section>
      <h1>Page Inspector</h1>
      <p className="muted">
        A health check for one page: who edits it, how often edits get undone, how it has been protected, and how many
        people read it.
      </p>
      <Hint anchor="page">
        type the name of any article to see who writes it, how much vandalism it attracts and how fast that gets
        cleaned up, its protection history, and its daily readers over the last 60 days.
      </Hint>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(input);
        }}
      >
        <label>
          Page title
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. Earth" />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "Inspecting…" : "Inspect"}
        </button>
        <ExampleButton
          onClick={() => {
            setInput("Earth");
            run("Earth");
          }}
        />
      </form>

      {recent.length > 0 && (
        <div className="recent">
          <span className="muted">Recent:</span>
          {recent.map((t) => (
            <button
              key={t}
              className="chip"
              onClick={() => {
                setInput(t);
                run(t);
              }}
            >
              {t}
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

      {r && (
        <>
          <div className="panel-head">
            <h2>
              <a href={wikiLink(r.title)} target="_blank" rel="noreferrer">
                {r.title}
              </a>
            </h2>
            <span className="handoffs">
              <a className="handoff" href={`/listener?add=${encodeURIComponent(r.title)}`}>
                Watch in the Listener →
              </a>
              <a className="handoff" href={`/sources?articles=${encodeURIComponent(r.title)}`}>
                Compare its sources →
              </a>
            </span>
          </div>
          <CopyLinkButton />
          {r.partial && (
            <p className="muted">
              Editor and revert figures cover the latest {LIMIT} edits, back to {fmtDay(r.revs[0]?.timestamp)}.
            </p>
          )}
          <div className="summary">
            <div>
              <span className="stat-value small">{fmtDay(r.created?.timestamp)}</span>
              <span className="stat-label">Created{r.created?.user && ` by ${r.created.user}`}</span>
            </div>
            <div>
              <span className="stat-value">{r.revs.length ? (r.revs.length / Math.max(1, spanDays)).toFixed(1) : "0"}</span>
              <span className="stat-label">Edits per day (recent)</span>
            </div>
            <div>
              <span className="stat-value">{r.editors.length}</span>
              <span className="stat-label">
                Editors · {Math.round(r.anonShare * 100)}% of edits logged-out
              </span>
            </div>
            <div>
              <span className="stat-value">{r.restores.length}</span>
              <span className="stat-label">
                Exact restores · {r.revs.length ? Math.round((r.restores.length / r.revs.length) * 100) : 0}% of edits
                {median !== null && ` · median fix ${formatDuration(median)}`}
              </span>
            </div>
            <div>
              <span className="stat-value small">{describeLevel(r.protection)}</span>
              <span className="stat-label">Protection now</span>
            </div>
            <div>
              <span className="stat-value">{views.toLocaleString()}</span>
              <span className="stat-label">Views, last 60 days · {Math.round(views / Math.max(1, r.views.length)).toLocaleString()}/day</span>
            </div>
          </div>

          <div className="grid2">
            <div className="panel">
              <h2>Daily views, last 60 days</h2>
              <Sparkline data={r.views} height={90} label={`Daily views of ${r.title} over the last 60 days`} />
              <div className="tc-foot">
                <span className="muted">{r.views[0]?.date}</span>
                <span className="muted">Hover a bar for the exact number</span>
                <span className="muted">{r.views[r.views.length - 1]?.date}</span>
              </div>
            </div>

            <div className="panel">
              <h2>Top editors (latest {r.revs.length} edits)</h2>
              <table>
                <thead>
                  <tr>
                    <th>Editor</th>
                    <th className="num">Edits</th>
                    <th className="num">Share</th>
                    <th className="num">Net bytes</th>
                    <th className="num">Last edit</th>
                  </tr>
                </thead>
                <tbody>
                  {r.editors.slice(0, 10).map((e) => (
                    <tr key={e.user}>
                      <td>
                        <a href={`/stats?user=${encodeURIComponent(e.user)}`} title="Open in User Stats">
                          {e.user}
                        </a>
                      </td>
                      <td className="num">{e.edits}</td>
                      <td className="num">{Math.round((e.edits / r.revs.length) * 100)}%</td>
                      <td className={`num ${e.bytes > 0 ? "up" : e.bytes < 0 ? "down" : ""}`}>
                        {e.bytes > 0 ? "+" : ""}
                        {e.bytes.toLocaleString()}
                      </td>
                      <td className="num">{fmtDay(e.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel">
              <h2>Recent exact restores</h2>
              {r.restores.length === 0 ? (
                <p className="muted">No edits in this range were undone byte for byte.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Undone</th>
                      <th>Restored by</th>
                      <th className="num">Time to fix</th>
                      <th>Diffs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.restores.slice(0, 8).map((x) => (
                      <tr key={x.restore.revid}>
                        <td>{fmtDay(x.restore.timestamp)}</td>
                        <td>
                          {x.revertedCount} by {x.firstReverted.user ?? "(hidden)"}
                        </td>
                        <td>
                          {x.restore.user ?? "(hidden)"}
                          {x.restore.comment && (
                            <>
                              <br />
                              <span className="muted comment">{plainComment(x.restore.comment)}</span>
                            </>
                          )}
                        </td>
                        <td className="num">{formatDuration(x.delayMs)}</td>
                        <td>
                          <a href={diffUrl(x.restoredTo.revid, x.lastReverted.revid)} target="_blank" rel="noreferrer">
                            Undone
                          </a>{" "}
                          ·{" "}
                          <a href={diffUrl(x.lastReverted.revid, x.restore.revid)} target="_blank" rel="noreferrer">
                            Restore
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="panel">
              <h2>Protection history</h2>
              {r.log.length === 0 ? (
                <p className="muted">This page has never been protected.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Action</th>
                      <th>By</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.log.map((l, i) => (
                      <tr key={i}>
                        <td>{fmtDay(l.timestamp)}</td>
                        <td>
                          {l.action}
                          {l.params?.description && (
                            <>
                              <br />
                              <span className="muted comment">{l.params.description}</span>
                            </>
                          )}
                        </td>
                        <td>{l.user ?? "(hidden)"}</td>
                        <td>
                          <span className="muted comment">{plainComment(l.comment)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
