"use client";

import { Fragment, useEffect, useState } from "react";
import { apiGet, apiList, currentWiki, nsName, wikiLink } from "@/lib/wiki";
import { clearRecent, loadRecent, saveRecent } from "@/lib/storage";
import ExampleButton from "@/components/ExampleButton";
import Hint from "@/components/Hint";
import CopyLinkButton from "@/components/CopyLinkButton";
import { readUrl, writeUrl } from "@/lib/urlstate";

type Contrib = { ns: number; title: string; timestamp: string };

type Summary = {
  registration?: string;
  editcount: number;
  groups: string[];
  ageYears: number | null;
  firstEdit?: Contrib;
  lastEdit?: Contrib;
};
type LogEvent = { type: string; action: string; timestamp: string };

type PeriodStats = {
  label: string;
  start: Date;
  end: Date;
  edits: Map<string, number>;
  pages: Map<string, number>;
  timecard: number[][]; // [weekday 0=Sun][hour 0-23], UTC
  actions: Map<string, number>;
  totalEdits: number;
  totalActions: number;
  partial: boolean;
};

type Query = { user: string; from: string; to: string };

const RECENT_KEY = "ww-stats-recent";
const DAY = 24 * 60 * 60 * 1000;

// Log types that only administrators (or similar roles) can perform.
const ADMIN_LOG_TYPES = new Set(["block", "delete", "protect", "rights", "merge", "import", "suppress"]);

function iso(d: Date) {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function fmtDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function countBy<T>(items: T[], key: (x: T) => string) {
  const m = new Map<string, number>();
  for (const x of items) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return m;
}

async function fetchPeriod(user: string, start: Date, end: Date, label: string): Promise<PeriodStats> {
  // The API lists newest first, so "start" is the later timestamp.
  const contribs = await apiList<Contrib>(
    { list: "usercontribs", ucuser: user, ucstart: iso(end), ucend: iso(start), uclimit: "max", ucprop: "title|timestamp" },
    "usercontribs",
  );
  const logs = await apiList<LogEvent>(
    { list: "logevents", leuser: user, lestart: iso(end), leend: iso(start), lelimit: "max", leprop: "type|timestamp" },
    "logevents",
  );
  return {
    label,
    start,
    end,
    edits: countBy(contribs.items, (c) => nsName(c.ns)),
    pages: countBy(contribs.items, (c) => c.title),
    timecard: makeTimecard(contribs.items),
    actions: countBy(logs.items, (l) => (l.type === l.action ? l.type : `${l.type}/${l.action}`)),
    totalEdits: contribs.items.length,
    totalActions: logs.items.length,
    partial: contribs.partial || logs.partial,
  };
}

function makeTimecard(items: Contrib[]) {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const c of items) {
    const d = new Date(c.timestamp);
    grid[d.getUTCDay()][d.getUTCHours()]++;
  }
  return grid;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Edits by weekday and hour (UTC), like XTools' timecard. One hue, light to dark.
function Timecard({ a, b }: { a: PeriodStats; b: PeriodStats }) {
  const [which, setWhich] = useState<"b" | "a">("b");
  const p = which === "b" ? b : a;
  const max = Math.max(1, ...p.timecard.flat());
  const level = (n: number) => (n === 0 ? 0 : Math.min(5, Math.ceil((n / max) * 5)));
  const busiest = p.timecard
    .flatMap((row, d) => row.map((n, h) => ({ n, d, h })))
    .sort((x, y) => y.n - x.n)[0];
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>When they edit (UTC)</h2>
        <div className="seg">
          <button className={which === "a" ? "on" : ""} onClick={() => setWhich("a")}>
            Previous period
          </button>
          <button className={which === "b" ? "on" : ""} onClick={() => setWhich("b")}>
            Selected period
          </button>
        </div>
      </div>
      <div className="timecard" role="table" aria-label="Edits by weekday and hour">
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="tc-hour">
            {h % 3 === 0 ? h : ""}
          </span>
        ))}
        {p.timecard.map((row, d) => (
          <Fragment key={d}>
            <span className="tc-day">{DAYS[d]}</span>
            {row.map((n, h) => (
              <span
                key={h}
                className={`tc-cell l${level(n)}`}
                role="cell"
                aria-label={`${DAYS[d]} ${h}:00 UTC, ${n} edits`}
                title={`${DAYS[d]} ${String(h).padStart(2, "0")}:00 to ${String(h).padStart(2, "0")}:59 UTC: ${n} edit${n === 1 ? "" : "s"}`}
              />
            ))}
          </Fragment>
        ))}
      </div>
      <div className="tc-foot">
        <span className="muted">
          {busiest && busiest.n > 0
            ? `Busiest hour: ${DAYS[busiest.d]} ${String(busiest.h).padStart(2, "0")}:00 UTC (${busiest.n} edits).`
            : "No edits in this period."}
        </span>
        <span className="tc-legend muted">
          Fewer <i className="tc-cell l1" />
          <i className="tc-cell l2" />
          <i className="tc-cell l3" />
          <i className="tc-cell l4" />
          <i className="tc-cell l5" /> More
        </span>
      </div>
    </div>
  );
}

// The XTools-style account summary: three small requests.
async function fetchSummary(user: string): Promise<Summary> {
  const info = await apiGet<{
    query?: { users?: { missing?: boolean; invalid?: boolean; registration?: string; editcount?: number; groups?: string[] }[] };
  }>({ action: "query", list: "users", ususers: user, usprop: "registration|editcount|groups" });
  const u = info.query?.users?.[0];
  if (!u || u.missing || u.invalid) throw new Error(`There is no user named "${user}" on ${currentWiki()}.`);
  const one = (dir: "newer" | "older") =>
    apiGet<{ query?: { usercontribs?: Contrib[] } }>({
      action: "query",
      list: "usercontribs",
      ucuser: user,
      uclimit: 1,
      ucdir: dir,
      ucprop: "title|timestamp",
    }).then((d) => d.query?.usercontribs?.[0]);
  const firstEdit = await one("newer");
  const lastEdit = await one("older");
  return {
    registration: u.registration,
    editcount: u.editcount ?? 0,
    ageYears: u.registration ? (Date.now() - Date.parse(u.registration)) / (365.25 * DAY) : null,
    groups: (u.groups ?? []).filter((g) => g !== "*" && g !== "user"),
    firstEdit,
    lastEdit,
  };
}

function fmtDay(ts?: string) {
  return ts ? new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Unknown";
}

function SummaryCard({ s }: { s: Summary }) {
  return (
    <div className="summary">
      <div>
        <span className="stat-value">{s.editcount.toLocaleString()}</span>
        <span className="stat-label">Total edits (all time)</span>
      </div>
      <div>
        <span className="stat-value small">{fmtDay(s.registration)}</span>
        <span className="stat-label">
          Registered{s.ageYears !== null && ` · ${s.ageYears.toFixed(1)} years ago`}
        </span>
      </div>
      <div>
        <span className="stat-value small">{fmtDay(s.firstEdit?.timestamp)}</span>
        <span className="stat-label">First edit{s.firstEdit && `: ${s.firstEdit.title}`}</span>
      </div>
      <div>
        <span className="stat-value small">{fmtDay(s.lastEdit?.timestamp)}</span>
        <span className="stat-label">Latest edit{s.lastEdit && `: ${s.lastEdit.title}`}</span>
      </div>
      <div>
        <span className="stat-value small">{s.groups.length ? s.groups.join(", ") : "None"}</span>
        <span className="stat-label">User groups</span>
      </div>
    </div>
  );
}

// Paired horizontal bars per namespace: previous period vs selected period.
function NamespaceChart({ a, b }: { a: PeriodStats; b: PeriodStats }) {
  const keys = [...new Set([...a.edits.keys(), ...b.edits.keys()])]
    .sort((x, y) => (b.edits.get(y) ?? 0) + (a.edits.get(y) ?? 0) - ((b.edits.get(x) ?? 0) + (a.edits.get(x) ?? 0)))
    .slice(0, 8);
  const max = Math.max(1, ...keys.flatMap((k) => [a.edits.get(k) ?? 0, b.edits.get(k) ?? 0]));
  if (keys.length === 0) return null;
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Edits by namespace, compared</h2>
        <div className="legend">
          <span><i className="sw prev" /> Previous period</span>
          <span><i className="sw sel" /> Selected period</span>
        </div>
      </div>
      <div className="chart">
        {keys.map((k) => {
          const va = a.edits.get(k) ?? 0;
          const vb = b.edits.get(k) ?? 0;
          return (
            <div className="chart-row" key={k}>
              <span className="chart-label">{k}</span>
              <div className="chart-bars">
                <div className="bar-line" title={`${k}, previous period: ${va} edits`}>
                  <div className="bar prev" style={{ width: `${(va / max) * 100}%` }} />
                  <span className="bar-val">{va}</span>
                </div>
                <div className="bar-line" title={`${k}, selected period: ${vb} edits`}>
                  <div className="bar sel" style={{ width: `${(vb / max) * 100}%` }} />
                  <span className="bar-val">{vb}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TopPages({ a, b }: { a: PeriodStats; b: PeriodStats }) {
  const top = [...b.pages.entries()].sort((x, y) => y[1] - x[1]).slice(0, 10);
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Most-edited pages in the selected period</h2>
        {top.length > 0 && (
          <a className="handoff" href={`/listener?add=${encodeURIComponent(top.slice(0, 10).map(([t]) => t).join("|"))}`}>
            Watch these in the Listener →
          </a>
        )}
      </div>
      {top.length === 0 ? (
        <p className="muted">No edits in the selected period.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Page</th>
              <th className="num">Previous period</th>
              <th className="num">Selected period</th>
              <th className="num">Change</th>
            </tr>
          </thead>
          <tbody>
            {top.map(([title, n]) => (
              <tr key={title}>
                <td>
                  <a href={wikiLink(title)} target="_blank" rel="noreferrer">
                    {title}
                  </a>
                </td>
                <td className="num">{a.pages.get(title) ?? 0}</td>
                <td className="num">{n}</td>
                <Change before={a.pages.get(title) ?? 0} after={n} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Change({ before, after }: { before: number; after: number }) {
  const diff = after - before;
  const pct = before === 0 ? null : Math.round((diff / before) * 100);
  const cls = diff > 0 ? "up" : diff < 0 ? "down" : "";
  return (
    <td className={`num ${cls}`}>
      {diff > 0 ? "+" : ""}
      {diff}
      {pct !== null && diff !== 0 && <span className="muted"> ({pct > 0 ? "+" : ""}{pct}%)</span>}
    </td>
  );
}

function CompareTable({
  title,
  a,
  b,
  rowsA,
  rowsB,
  totalA,
  totalB,
  highlight,
}: {
  title: string;
  a: PeriodStats;
  b: PeriodStats;
  rowsA: Map<string, number>;
  rowsB: Map<string, number>;
  totalA: number;
  totalB: number;
  highlight?: (key: string) => boolean;
}) {
  const keys = [...new Set([...rowsA.keys(), ...rowsB.keys()])].sort(
    (x, y) => (rowsB.get(y) ?? 0) + (rowsA.get(y) ?? 0) - ((rowsB.get(x) ?? 0) + (rowsA.get(x) ?? 0)),
  );
  return (
    <div className="panel">
      <h2>{title}</h2>
      {keys.length === 0 ? (
        <p className="muted">None in either period.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th></th>
              <th className="num">{a.label}<br /><span className="muted">{fmtDate(a.start)} to {fmtDate(a.end)}</span></th>
              <th className="num">{b.label}<br /><span className="muted">{fmtDate(b.start)} to {fmtDate(b.end)}</span></th>
              <th className="num">Change</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k}>
                <td>
                  {k} {highlight?.(k) && <span className="badge">admin</span>}
                </td>
                <td className="num">{rowsA.get(k) ?? 0}</td>
                <td className="num">{rowsB.get(k) ?? 0}</td>
                <Change before={rowsA.get(k) ?? 0} after={rowsB.get(k) ?? 0} />
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Total</th>
              <th className="num">{totalA}</th>
              <th className="num">{totalB}</th>
              <Change before={totalA} after={totalB} />
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  );
}

export default function StatsTool() {
  const [today] = useState(() => fmtDate(new Date()));
  const [fromUrl] = useState(() =>
    readUrl<Query>({ user: "", from: fmtDate(new Date(Date.now() - 29 * DAY)), to: fmtDate(new Date()) }),
  );
  const [q, setQ] = useState<Query>(() => ({
    user: "",
    from: fmtDate(new Date(Date.now() - 29 * DAY)),
    to: fmtDate(new Date()),
    ...fromUrl,
  }));
  const [recent, setRecent] = useState<Query[]>(() => loadRecent<Query>(RECENT_KEY));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ user: string; summary: Summary; a: PeriodStats; b: PeriodStats } | null>(null);


  async function run(query: Query) {
    setError("");
    setResult(null);
    const user = query.user.trim().replace(/^User:/i, "");
    const start = new Date(`${query.from}T00:00:00Z`);
    const end = new Date(`${query.to}T23:59:59Z`);
    if (!user) return setError("Enter a username.");
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end)
      return setError("Pick a start date that is on or before the end date.");
    const len = end.getTime() - start.getTime() + 1000;
    const prevEnd = new Date(start.getTime() - 1000);
    const prevStart = new Date(start.getTime() - len);
    setLoading(true);
    try {
      const summary = await fetchSummary(user);
      const b = await fetchPeriod(user, start, end, "Selected period");
      const a = await fetchPeriod(user, prevStart, prevEnd, "Previous period");
      setResult({ user, summary, a, b });
      setRecent(saveRecent(RECENT_KEY, { ...query, user }));
      writeUrl({ user, from: query.from, to: query.to });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Runs once, when the page was opened from a shared link.
    if (!(fromUrl?.user)) return;
    const t = setTimeout(() => run(fromUrl!), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section>
      <h1>User &amp; Admin Stats</h1>
      <p className="muted">
        Counts a user&apos;s public edits by namespace and logged actions by type, for the dates you
        pick and for the period of the same length just before it.
      </p>
      <Hint anchor="stats">
        type any Wikipedia username to see how much that person edited, and which admin actions they took, in the dates you pick compared with the same-length period before. It answers questions like &ldquo;is this admin less active than last month?&rdquo;
      </Hint>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
      >
        <label>
          Username
          <input value={q.user} onChange={(e) => setQ({ ...q, user: e.target.value })} placeholder="e.g. Jimbo Wales" />
        </label>
        <label>
          From
          <input type="date" value={q.from} max={q.to} onChange={(e) => setQ({ ...q, from: e.target.value })} />
        </label>
        <label>
          To
          <input type="date" value={q.to} min={q.from} max={today} onChange={(e) => setQ({ ...q, to: e.target.value })} />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "Loading…" : "Compare"}
        </button>
        <ExampleButton
          onClick={() => {
            const ex = { ...q, user: "Anomie" };
            setQ(ex);
            run(ex);
          }}
        />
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
              {r.user} · {r.from} to {r.to}
            </button>
          ))}
          <button className="link" onClick={() => { clearRecent(RECENT_KEY); setRecent([]); }}>
            Clear
          </button>
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          <h2>
            <a href={wikiLink(`User:${result.user}`)} target="_blank" rel="noreferrer">
              {result.user}
            </a>
          </h2>
          {(result.a.partial || result.b.partial) && (
            <p className="warn">Partial results: this user has more activity than the app loads at once, so some counts are low.</p>
          )}
          <CopyLinkButton />
          <SummaryCard s={result.summary} />
          <div className="grid2">
            <NamespaceChart a={result.a} b={result.b} />
            <CompareTable
              title="Edits by namespace"
              a={result.a}
              b={result.b}
              rowsA={result.a.edits}
              rowsB={result.b.edits}
              totalA={result.a.totalEdits}
              totalB={result.b.totalEdits}
            />
            <CompareTable
              title="Logged actions by type"
              a={result.a}
              b={result.b}
              rowsA={result.a.actions}
              rowsB={result.b.actions}
              totalA={result.a.totalActions}
              totalB={result.b.totalActions}
              highlight={(k) => ADMIN_LOG_TYPES.has(k.split("/")[0])}
            />
            <Timecard a={result.a} b={result.b} />
            <TopPages a={result.a} b={result.b} />
          </div>
        </>
      )}
    </section>
  );
}
