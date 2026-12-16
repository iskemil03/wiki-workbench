"use client";

import { useState } from "react";
import { currentWiki, isWikimediaHost, setWiki, WIKIS } from "@/lib/wiki";

// Header dropdown: which Wikimedia wiki every tool reads from.
export default function WikiSwitcher() {
  const [wiki] = useState(currentWiki);
  const [custom, setCustom] = useState(false);
  const [other, setOther] = useState("");
  const [error, setError] = useState("");
  const known = WIKIS.some((w) => w.host === wiki);

  function go(host: string) {
    setWiki(host);
    // Reload without any ?wiki= so the new choice takes effect everywhere.
    const params = new URLSearchParams(window.location.search);
    params.delete("wiki");
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    window.location.reload();
  }

  if (custom)
    return (
      <form
        className="wiki-switch"
        onSubmit={(e) => {
          e.preventDefault();
          const host = other.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
          if (!isWikimediaHost(host)) return setError("Use a Wikimedia wiki address, e.g. nl.wikipedia.org");
          go(host);
        }}
      >
        <label className="sr-only" htmlFor="wiki-other">
          Wiki address
        </label>
        <input id="wiki-other" value={other} onChange={(e) => setOther(e.target.value)} placeholder="nl.wikipedia.org" autoFocus />
        <button type="submit">Go</button>
        <button type="button" className="link" onClick={() => setCustom(false)}>
          Cancel
        </button>
        {error && (
          <span className="wiki-error" role="alert">
            {error}
          </span>
        )}
      </form>
    );

  return (
    <div className="wiki-switch">
      <label htmlFor="wiki-select" className="sr-only">
        Wiki
      </label>
      <select
        id="wiki-select"
        value={wiki}
        onChange={(e) => (e.target.value === "__other" ? setCustom(true) : go(e.target.value))}
        title="Which wiki the tools read from"
      >
        {!known && <option value={wiki}>{wiki}</option>}
        {WIKIS.map((w) => (
          <option key={w.host} value={w.host}>
            {w.label}
          </option>
        ))}
        <option value="__other">Other Wikimedia wiki…</option>
      </select>
    </div>
  );
}
