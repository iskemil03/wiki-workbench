"use client";

import { useEffect, useState } from "react";
import { apiGet, apiList, NAMESPACES, stripNs, wikiLink } from "@/lib/wiki";
import { clearRecent, loadRecent, saveRecent } from "@/lib/storage";
import { downloadCsv } from "@/lib/csv";
import ExampleButton from "@/components/ExampleButton";
import Hint from "@/components/Hint";
import CopyLinkButton from "@/components/CopyLinkButton";
import { readUrl, writeUrl } from "@/lib/urlstate";

type Query = {
  ns: number;
  advanced: boolean;
  oldPrefix: string;
  newPrefix: string;
  searchPrefix: string;
  pattern: string;
  replacement: string;
  skipRedirects: boolean;
};

type Status = "ok" | "exists" | "duplicate" | "chain" | "invalid";
type Row = { from: string; to: string; status: Status };

const RECENT_KEY = "ww-titlegrep-recent";
const EXAMPLE: Query = {
  ns: 10,
  advanced: true,
  oldPrefix: "",
  newPrefix: "",
  searchPrefix: "Cite w",
  pattern: "^Cite w(.*)$",
  replacement: "Cite x$1",
  skipRedirects: true,
};
const MAX_CHECK = 500; // proposed titles checked for existence (50 per request)

const STATUS_TEXT: Record<Status, string> = {
  ok: "Ready",
  exists: "Target already exists",
  duplicate: "Several pages would get this title",
  chain: "Target is also renamed in this batch",
  invalid: "Not a valid title",
};

function nsPrefix(ns: number) {
  return ns === 0 ? "" : `${NAMESPACES[ns]}:`;
}

// Wikipedia stores titles with a capital first letter and spaces, not underscores.
function clean(t: string) {
  const s = t.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function validTitle(t: string) {
  return t.length > 0 && t.length <= 255 && !/[#<>[\]|{}]/.test(t);
}

async function existingTitles(titles: string[]) {
  const exists = new Set<string>();
  for (let i = 0; i < titles.length; i += 50) {
    const data = await apiGet<{ query?: { pages?: { title: string; missing?: boolean; invalid?: boolean }[] } }>({
      action: "query",
      titles: titles.slice(i, i + 50).join("|"),
    });
    for (const p of data.query?.pages ?? []) if (!p.missing && !p.invalid) exists.add(p.title);
  }
  return exists;
}

export default function TitleGrepTool() {
  const blank: Query = {
    ns: 0,
    advanced: false,
    oldPrefix: "",
    newPrefix: "",
    searchPrefix: "",
    pattern: "",
    replacement: "",
    skipRedirects: true,
  };
  const [fromUrl] = useState(() => readUrl<Query>(blank));
  const [q, setQ] = useState<Query>(() => fromUrl ?? blank);
  const [recent, setRecent] = useState<Query[]>(() => loadRecent<Query>(RECENT_KEY));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [copiedRm, setCopiedRm] = useState(0);

  async function run(query: Query) {
    setError("");
    setRows(null);
    setNotes([]);
    const prefix = clean(query.advanced ? query.searchPrefix : query.oldPrefix);
    if (!prefix) return setError(query.advanced ? "Enter a search prefix so the app only loads matching titles." : "Enter the old prefix.");
    let re: RegExp | null = null;
    if (query.advanced) {
      if (!query.pattern) return setError("Enter a pattern.");
      try {
        re = new RegExp(query.pattern);
      } catch (e) {
        return setError(`The pattern is not a valid regular expression: ${e instanceof Error ? e.message : e}`);
      }
    } else if (!query.newPrefix.trim()) return setError("Enter the new prefix.");

    setLoading(true);
    try {
      const { items, partial } = await apiList<{ title: string }>(
        {
          list: "allpages",
          apnamespace: query.ns,
          apprefix: prefix,
          apfilterredir: query.skipRedirects ? "nonredirects" : "all",
          aplimit: "max",
        },
        "allpages",
      );
      const proposed: Row[] = [];
      for (const { title } of items) {
        // The wiki returns its own (possibly translated) namespace name, e.g. "Vorlage:".
        const bare = stripNs(title, query.ns);
        const pre = title.slice(0, title.length - bare.length);
        let to: string;
        if (re) {
          if (!re.test(bare)) continue;
          to = bare.replace(re, query.replacement);
        } else {
          to = query.newPrefix + bare.slice(prefix.length);
        }
        to = pre + clean(to);
        if (to !== title) proposed.push({ from: title, to, status: "ok" });
      }

      // Flag problems: invalid titles, duplicates, targets that already exist.
      const counts = new Map<string, number>();
      for (const r of proposed) counts.set(r.to, (counts.get(r.to) ?? 0) + 1);
      const sources = new Set(items.map((i) => i.title));
      const toCheck = [...new Set(proposed.filter((r) => validTitle(r.to)).map((r) => r.to))];
      const exists = await existingTitles(toCheck.slice(0, MAX_CHECK));
      for (const r of proposed) {
        if (!validTitle(r.to)) r.status = "invalid";
        else if ((counts.get(r.to) ?? 0) > 1) r.status = "duplicate";
        else if (exists.has(r.to)) r.status = sources.has(r.to) ? "chain" : "exists";
      }

      const n: string[] = [];
      if (partial) n.push("More than 5,000 titles start with this prefix, so only the first 5,000 were loaded. Use a longer prefix.");
      if (toCheck.length > MAX_CHECK)
        n.push(`Only the first ${MAX_CHECK} proposed titles were checked for existing pages.`);
      if (items.length === 0)
        n.push(`No titles in the ${NAMESPACES[query.ns]} namespace start with "${prefix}". Check the namespace and prefix.`);
      if (items.length > 0 && proposed.length === 0) n.push(`${items.length} titles matched the prefix, but none would change.`);
      setNotes(n);
      setRows(proposed);
      setRecent(saveRecent(RECENT_KEY, query));
      writeUrl(
        query.advanced
          ? { ns: query.ns, advanced: true, searchPrefix: query.searchPrefix, pattern: query.pattern, replacement: query.replacement, skipRedirects: query.skipRedirects ? "1" : "0" }
          : { ns: query.ns, oldPrefix: query.oldPrefix, newPrefix: query.newPrefix, skipRedirects: query.skipRedirects ? "1" : "0" },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Runs once, when the page was opened from a shared link.
    if (!(fromUrl && (fromUrl.oldPrefix || fromUrl.searchPrefix))) return;
    const t = setTimeout(() => run(fromUrl!), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copyMoveRequest() {
    const ready = (rows ?? []).filter((r) => r.status === "ok");
    const lines = ready.flatMap((r, i) => [`| current${i + 1} = ${r.from}`, `| new${i + 1} = ${r.to}`]);
    const text = ["{{subst:Requested move", ...lines, "| reason = ", "}}"].join("\n");
    await navigator.clipboard.writeText(text);
    setCopiedRm(ready.length);
    setTimeout(() => setCopiedRm(0), 2500);
  }

  const problems = rows?.filter((r) => r.status !== "ok").length ?? 0;
  const shown = rows ? (onlyProblems ? rows.filter((r) => r.status !== "ok") : rows) : [];

  return (
    <section>
      <h1>Title Grep</h1>
      <p className="muted">
        Finds pages whose titles start with a prefix and previews them renamed. Problems are flagged before anything is
        moved. The app never moves pages; you do that on Wikipedia.
      </p>
      <Hint anchor="title-grep">
        when a group of pages needs new names (for example, a WikiProject renames itself), this lists every page that would be renamed and warns you about names that are already taken or would collide, before anyone moves anything.
      </Hint>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
      >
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
        {!q.advanced ? (
          <>
            <label>
              Old prefix
              <input value={q.oldPrefix} onChange={(e) => setQ({ ...q, oldPrefix: e.target.value })} placeholder="e.g. WikiProject Foo/" />
            </label>
            <label>
              New prefix
              <input value={q.newPrefix} onChange={(e) => setQ({ ...q, newPrefix: e.target.value })} placeholder="e.g. WikiProject Bar/" />
            </label>
          </>
        ) : (
          <>
            <label>
              Search prefix
              <input value={q.searchPrefix} onChange={(e) => setQ({ ...q, searchPrefix: e.target.value })} placeholder="e.g. WikiProject" />
            </label>
            <label>
              Pattern (regex)
              <input value={q.pattern} onChange={(e) => setQ({ ...q, pattern: e.target.value })} placeholder="e.g. ^WikiProject Foo/(.*)$" />
            </label>
            <label>
              Replacement
              <input value={q.replacement} onChange={(e) => setQ({ ...q, replacement: e.target.value })} placeholder="e.g. WikiProject Bar/$1" />
            </label>
          </>
        )}
        <button type="submit" disabled={loading}>
          {loading ? "Searching…" : "Preview"}
        </button>
        <ExampleButton
          onClick={() => {
            setQ(EXAMPLE);
            run(EXAMPLE);
          }}
        />
        <div className="options">
          <label className="check">
            <input type="checkbox" checked={q.advanced} onChange={(e) => setQ({ ...q, advanced: e.target.checked })} />
            Advanced (regular expression)
          </label>
          <label className="check">
            <input type="checkbox" checked={q.skipRedirects} onChange={(e) => setQ({ ...q, skipRedirects: e.target.checked })} />
            Skip redirects
          </label>
        </div>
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
              {nsPrefix(r.ns)}
              {r.advanced ? `${r.pattern} → ${r.replacement}` : `${r.oldPrefix} → ${r.newPrefix}`}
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
      {notes.map((n) => (
        <p key={n} className="warn">
          {n}
        </p>
      ))}

      {rows && <CopyLinkButton />}
      {rows && (
        <div className="panel">
          <div className="panel-head">
            <h2>
              {rows.length.toLocaleString()} renames{" "}
              {rows.length > 0 && (
                <span className={problems ? "bad" : "good"}>
                  · {problems ? `${problems} with problems` : "no problems found"}
                </span>
              )}
            </h2>
            <div className="row-gap">
              <label className="check">
                <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
                Problems only
              </label>
              <button
                className="chip"
                disabled={rows.length === problems}
                title="Copies the rows marked Ready as a Requested moves template to paste on a talk page"
                onClick={copyMoveRequest}
              >
                {copiedRm ? `Copied ${copiedRm} moves ✓` : "Copy as move request"}
              </button>
              <button
                className="chip"
                disabled={rows.length === 0}
                onClick={() =>
                  downloadCsv("title-grep-preview.csv", [
                    ["current_title", "proposed_title", "status"],
                    ...rows.map((r) => [r.from, r.to, STATUS_TEXT[r.status]]),
                  ])
                }
              >
                Export CSV
              </button>
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="muted">Nothing to show.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Current title</th>
                  <th>Proposed title</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 1000).map((r) => (
                  <tr key={r.from}>
                    <td>
                      <a href={wikiLink(r.from)} target="_blank" rel="noreferrer">
                        {r.from}
                      </a>
                    </td>
                    <td>
                      {r.status === "exists" || r.status === "chain" ? (
                        <a href={wikiLink(r.to)} target="_blank" rel="noreferrer">
                          {r.to}
                        </a>
                      ) : (
                        r.to
                      )}
                    </td>
                    <td className={r.status === "ok" ? "good" : r.status === "chain" ? "" : "bad"}>{STATUS_TEXT[r.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {shown.length > 1000 && <p className="muted">Showing the first 1,000. The CSV has all of them.</p>}
        </div>
      )}
    </section>
  );
}
