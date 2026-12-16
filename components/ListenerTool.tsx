"use client";

import { useEffect, useRef, useState } from "react";
import { apiGet, currentWiki, wikiLink } from "@/lib/wiki";
import { diffUrl, editWarPages, findRestores, formatDuration, plainComment, type Restore, type Rev } from "@/lib/reverts";
import ExampleButton from "@/components/ExampleButton";
import Sparkline, { toDays, totalViews, type DayValue } from "@/components/Sparkline";
import Hint from "@/components/Hint";

const STREAM = "https://stream.wikimedia.org/v2/stream/recentchange";
// Watch lists and review marks are kept per wiki.
const WATCH_KEY = `ww-listener-watch:${currentWiki()}`;
const REVIEWED_KEY = `ww-listener-reviewed:${currentWiki()}`;
const NOTIFY_KEY = "ww-listener-notify";
const MAX_WATCH = 10;
const HISTORY = 50; // past revisions scanned per page
const EXAMPLE = ["Cristiano Ronaldo", "Taylor Swift", "Earth"];

type PageInfo = { title: string; protection: string; views?: DayValue[] };
type LiveEdit = { revid: number; oldid: number; title: string; user: string; comment: string; time: number; sizeDiff: number };

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

function describeProtection(p: { type: string; level: string; expiry: string }[] = []) {
  const edit = p.find((x) => x.type === "edit");
  if (!edit) return "Not protected";
  const names: Record<string, string> = {
    autoconfirmed: "Semi-protected",
    extendedconfirmed: "Extended-confirmed protected",
    templateeditor: "Template-protected",
    sysop: "Fully protected",
  };
  const until = edit.expiry === "infinity" ? "indefinitely" : `until ${edit.expiry.slice(0, 10)}`;
  return `${names[edit.level] ?? edit.level} ${until}`;
}

// One request per page: its last HISTORY revisions (with content hashes) and its protection.
async function loadPage(title: string) {
  const data = await apiGet<{
    query?: {
      pages?: {
        title: string;
        missing?: boolean;
        invalid?: boolean;
        protection?: { type: string; level: string; expiry: string }[];
        revisions?: Rev[];
        pageviews?: Record<string, number | null>;
      }[];
    };
  }>({
    action: "query",
    titles: title,
    prop: "revisions|info|pageviews",
    pvipdays: 30,
    inprop: "protection",
    rvprop: "ids|timestamp|user|comment|sha1|size",
    rvlimit: HISTORY,
    redirects: 1,
  });
  const page = data.query?.pages?.[0];
  if (!page || page.missing || page.invalid) throw new Error(`"${title}" does not exist on ${currentWiki()}.`);
  const revs = [...(page.revisions ?? [])].reverse();
  return {
    info: { title: page.title, protection: describeProtection(page.protection), views: toDays(page.pageviews) },
    restores: findRestores(page.title, revs),
  };
}

export default function ListenerTool() {
  const [watch, setWatch] = useState<PageInfo[]>(() => load(WATCH_KEY, []));
  const [reviewed, setReviewed] = useState<number[]>(() => load(REVIEWED_KEY, []));
  const [restores, setRestores] = useState<Restore[]>([]);
  const [live, setLive] = useState<LiveEdit[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [hideReviewed, setHideReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const watchRef = useRef(watch);

  useEffect(() => {
    watchRef.current = watch;
    localStorage.setItem(WATCH_KEY, JSON.stringify(watch));
  }, [watch]);
  useEffect(() => localStorage.setItem(REVIEWED_KEY, JSON.stringify(reviewed)), [reviewed]);

  // Restore ids already shown, so the live feed can tell which ones are new.
  const known = useRef(new Set<number>());
  const [notify, setNotify] = useState(() => localStorage.getItem(NOTIFY_KEY) === "1");
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  function mergeRestores(found: Restore[]) {
    for (const r of found) known.current.add(r.restore.revid);
    setRestores((prev) => {
      const byId = new Map(prev.map((r) => [r.restore.revid, r]));
      for (const r of found) byId.set(r.restore.revid, r);
      return [...byId.values()].sort((a, b) => Date.parse(b.restore.timestamp) - Date.parse(a.restore.timestamp));
    });
  }

  async function addPages(titles: string[]) {
    setError("");
    setBusy(true);
    try {
      for (const t of titles) {
        const clean = t.trim();
        if (!clean) continue;
        if (watchRef.current.length >= MAX_WATCH) throw new Error(`You can watch up to ${MAX_WATCH} pages.`);
        const { info, restores: found } = await loadPage(clean);
        if (watchRef.current.some((w) => w.title === info.title)) continue;
        watchRef.current = [...watchRef.current, info];
        setWatch(watchRef.current);
        mergeRestores(found);
      }
      setInput("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // When the tool opens: re-scan pages already on the list, then add any pages
  // passed in the address by another tool (?add=Page1|Page2).
  const scanned = useRef(false);
  useEffect(() => {
    if (scanned.current) return;
    scanned.current = true;
    const start = watchRef.current;
    const add = new URLSearchParams(window.location.search).get("add");
    if (add) window.history.replaceState(null, "", window.location.pathname);
    if (start.length === 0 && !add) return;
    (async () => {
      for (const w of start) {
        try {
          const { info, restores: found } = await loadPage(w.title);
          setWatch((prev) => prev.map((p) => (p.title === info.title ? info : p)));
          mergeRestores(found);
        } catch {
          /* page may have been deleted; keep it on the list */
        }
      }
      if (add) await addPages(add.split("|").filter((t) => !watchRef.current.some((w) => w.title === t)));
    })();
    // Runs once on open; addPages and mergeRestores only use refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The live feed: Wikimedia's public recent-changes stream, filtered in the browser.
  useEffect(() => {
    if (!running) return;
    const host = currentWiki();
    const es = new EventSource(STREAM);
    es.onopen = () => setStatus("Listening for edits to your pages…");
    es.onerror = () => setStatus("Connection dropped. Reconnecting…");
    es.onmessage = async (msg) => {
      let ev: {
        wiki: string;
        server_name: string;
        type: string;
        title: string;
        user: string;
        comment: string;
        timestamp: number;
        revision?: { new: number; old: number };
        length?: { new: number; old: number };
      };
      try {
        ev = JSON.parse(msg.data);
      } catch {
        return;
      }
      if (ev.server_name !== host || ev.type !== "edit" || !ev.revision) return;
      if (!watchRef.current.some((w) => w.title === ev.title)) return;
      setLive((prev) =>
        [
          {
            revid: ev.revision!.new,
            oldid: ev.revision!.old,
            title: ev.title,
            user: ev.user,
            comment: ev.comment,
            time: ev.timestamp * 1000,
            sizeDiff: (ev.length?.new ?? 0) - (ev.length?.old ?? 0),
          },
          ...prev,
        ].slice(0, 50),
      );
      // A new edit on a watched page: check whether it was an exact restore.
      try {
        const { info, restores: found } = await loadPage(ev.title);
        const fresh = found.filter((r) => !known.current.has(r.restore.revid));
        setWatch((prev) => prev.map((p) => (p.title === info.title ? info : p)));
        mergeRestores(found);
        // Desktop notification for restores that just happened (a standard browser feature).
        if (notifyRef.current && "Notification" in window && Notification.permission === "granted")
          for (const r of fresh)
            new Notification(`Restore on ${r.title}`, {
              body: `${r.restore.user ?? "Someone"} undid ${r.revertedCount} edit${r.revertedCount === 1 ? "" : "s"} by ${r.firstReverted.user ?? "(hidden)"} after ${formatDuration(r.delayMs)}.`,
              tag: String(r.restore.revid),
            });
      } catch {
        /* ignore; the next edit will try again */
      }
    };
    return () => {
      es.close();
      setStatus("");
    };
  }, [running]);

  const wars = editWarPages(restores);
  const unreviewed = restores.filter((r) => !reviewed.includes(r.restore.revid)).length;

  // Shows the number of unreviewed restores in the browser tab, so it is visible from other tabs.
  useEffect(() => {
    document.title = `${unreviewed ? `(${unreviewed}) ` : ""}Recent Changes Listener · Wiki Workbench`;
    return () => {
      document.title = "Wiki Workbench";
    };
  }, [unreviewed]);

  const isReviewed = (r: Restore) => reviewed.includes(r.restore.revid);
  const toggleReviewed = (id: number) =>
    setReviewed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-500)));
  const shown = hideReviewed ? restores.filter((r) => !isReviewed(r)) : restores;
  const [sel, setSel] = useState(0);
  const selIndex = Math.min(sel, Math.max(0, shown.length - 1));

  // Keyboard shortcuts for working through the list, Huggle-style.
  const keyState = useRef({ shown, selIndex });
  useEffect(() => {
    keyState.current = { shown, selIndex };
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const { shown: list, selIndex: i } = keyState.current;
      const cur = list[i];
      if (e.key === "j") setSel(Math.min(i + 1, list.length - 1));
      else if (e.key === "k") setSel(Math.max(i - 1, 0));
      else if (e.key === "r" && cur) toggleReviewed(cur.restore.revid);
      else if (e.key === "o" && cur) window.open(diffUrl(cur.lastReverted.revid, cur.restore.revid), "_blank", "noopener");
      else if (e.key === "u" && cur) window.open(diffUrl(cur.restoredTo.revid, cur.lastReverted.revid), "_blank", "noopener");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.querySelector("tr.sel")?.scrollIntoView({ block: "nearest" });
  }, [selIndex]);
  const watchedTitles = new Set(watch.map((w) => w.title));

  return (
    <section>
      <h1>Recent Changes Listener</h1>
      <p className="muted">
        Watch up to {MAX_WATCH} pages. The app scans each page&apos;s last {HISTORY} edits for exact restores (an edit that
        puts the page back to an earlier version, byte for byte), then follows Wikipedia&apos;s live edit feed and checks
        every new edit to those pages.
      </p>
      <Hint anchor="listener">
        pick a few pages that get vandalized or argued over. The app finds edits that were undone (reverts), who undid them and how fast, flags possible edit wars, and can watch the pages live.
      </Hint>

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          addPages([input]);
        }}
      >
        <label>
          Add a page
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. Earth" />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Loading…" : "Add"}
        </button>
        <ExampleButton onClick={() => addPages(EXAMPLE.filter((t) => !watchedTitles.has(t)))} />
        <button
          type="button"
          className={running ? "danger" : "go"}
          disabled={watch.length === 0}
          onClick={() => setRunning(!running)}
        >
          {running ? "Pause live feed" : "Start live feed"}
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {running && <p className={status.startsWith("Listening") ? "live" : "live waiting"} role="status">● {status || "Connecting…"}</p>}

      {wars.size > 0 && (
        <p className="warn">
          <strong>Possible edit war:</strong>{" "}
          {[...wars].map(([t, n]) => `${t} (${n} restores within 24 hours)`).join("; ")}. Wikipedia&apos;s{" "}
          <a href="https://en.wikipedia.org/wiki/Wikipedia:Edit_warring#The_three-revert_rule" target="_blank" rel="noreferrer">
            three-revert rule
          </a>{" "}
          may apply; check the diffs and the talk page.
        </p>
      )}

      {watch.length > 0 && (
        <div className="panel">
          <h2>Watched pages</h2>
          <table>
            <tbody>
              {watch.map((w) => (
                <tr key={w.title}>
                  <td>
                    <a href={wikiLink(w.title)} target="_blank" rel="noreferrer">
                      {w.title}
                    </a>
                    {wars.has(w.title) && <span className="badge war">edit war?</span>}
                  </td>
                  <td className="muted">{w.protection}</td>
                  <td className="spark-cell" title="Daily views, last 30 days">
                    {w.views && w.views.length > 0 && (
                      <>
                        <Sparkline data={w.views} label={`Daily views of ${w.title}, last 30 days`} />
                        <span className="muted spark-total">{totalViews(w.views).toLocaleString()} views / 30 days</span>
                      </>
                    )}
                  </td>
                  <td className="num">
                    {restores.filter((r) => r.title === w.title).length} restores found
                  </td>
                  <td className="num">
                    <button
                      className="link"
                      onClick={() => {
                        setWatch(watch.filter((x) => x.title !== w.title));
                        setRestores((prev) => prev.filter((r) => r.title !== w.title));
                      }}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {watch.length > 0 && (
        <div className="panel">
          <div className="panel-head">
            <h2>Exact restores ({shown.length})</h2>
            <button
              type="button"
              className={`chip ${notify ? "on" : ""}`}
              aria-pressed={notify}
              onClick={async () => {
                if (!notify && "Notification" in window && Notification.permission !== "granted") {
                  const p = await Notification.requestPermission();
                  if (p !== "granted") return setError("Notifications are blocked for this site in your browser settings.");
                }
                localStorage.setItem(NOTIFY_KEY, notify ? "0" : "1");
                setNotify(!notify);
              }}
            >
              {notify ? "🔔 Notifications on" : "🔕 Notify me of new restores"}
            </button>
            <label className="check">
              <input type="checkbox" checked={hideReviewed} onChange={(e) => setHideReviewed(e.target.checked)} />
              Hide reviewed
            </label>
          </div>
          <p className="muted kbd-help">
            Keyboard: <kbd>j</kbd>/<kbd>k</kbd> move · <kbd>r</kbd> mark reviewed · <kbd>o</kbd> open the restore ·{" "}
            <kbd>u</kbd> open what was undone
          </p>
          {shown.length === 0 ? (
            <p className="muted">None found yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Restored by</th>
                  <th className="num">Edits undone</th>
                  <th className="num">Time to restore</th>
                  <th>Diffs</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr
                    key={r.restore.revid}
                    className={`${isReviewed(r) ? "dim" : ""} ${i === selIndex ? "sel" : ""}`}
                    onClick={() => setSel(i)}
                    aria-selected={i === selIndex}
                  >
                    <td>
                      <a href={wikiLink(r.title)} target="_blank" rel="noreferrer">
                        {r.title}
                      </a>
                      <br />
                      <span className="muted">{new Date(r.restore.timestamp).toLocaleString()}</span>
                    </td>
                    <td>
                      {r.restore.user ?? "(hidden)"}
                      {r.restore.comment && (
                        <>
                          <br />
                          <span className="muted comment">{plainComment(r.restore.comment)}</span>
                        </>
                      )}
                    </td>
                    <td className="num">
                      {r.revertedCount}
                      <br />
                      <span className="muted">by {r.firstReverted.user ?? "(hidden)"}</span>
                    </td>
                    <td className="num">{formatDuration(r.delayMs)}</td>
                    <td>
                      <a href={diffUrl(r.restoredTo.revid, r.lastReverted.revid)} target="_blank" rel="noreferrer">
                        What was undone
                      </a>
                      <br />
                      <a href={diffUrl(r.lastReverted.revid, r.restore.revid)} target="_blank" rel="noreferrer">
                        The restore
                      </a>
                    </td>
                    <td className="num">
                      <button className="chip" onClick={() => toggleReviewed(r.restore.revid)}>
                        {isReviewed(r) ? "Reviewed ✓" : "Mark reviewed"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {running && (
        <div className="panel">
          <h2>Live edits to watched pages ({live.length})</h2>
          {live.length === 0 ? (
            <p className="muted">No edits yet. Busy pages usually get one within a few minutes.</p>
          ) : (
            <table>
              <tbody>
                {live.map((e) => (
                  <tr key={e.revid}>
                    <td className="muted">{new Date(e.time).toLocaleTimeString()}</td>
                    <td>{e.title}</td>
                    <td>{e.user}</td>
                    <td className={`num ${e.sizeDiff > 0 ? "up" : e.sizeDiff < 0 ? "down" : ""}`}>
                      {e.sizeDiff > 0 ? "+" : ""}
                      {e.sizeDiff}
                    </td>
                    <td>
                      <a href={diffUrl(e.oldid, e.revid)} target="_blank" rel="noreferrer">
                        diff
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {watch.length > 0 && (
        <p className="muted">
          Your watch list and review marks are saved in this browser only.{" "}
          <button
            className="link"
            onClick={() => {
              setRunning(false);
              setWatch([]);
              setRestores([]);
              setReviewed([]);
              setLive([]);
            }}
          >
            Clear everything
          </button>
        </p>
      )}
    </section>
  );
}
