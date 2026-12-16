// Finds "exact restores": an edit whose content hash (SHA-1) matches an
// earlier revision that is not its direct parent, meaning the edits in
// between were undone and the page went back to exactly that version.

export type Rev = { revid: number; parentid: number; user?: string; timestamp: string; comment?: string; sha1?: string; size?: number };

export type Restore = {
  title: string;
  restore: Rev; // the edit that restored the old text
  restoredTo: Rev; // the earlier version it went back to
  firstReverted: Rev;
  lastReverted: Rev;
  revertedCount: number;
  delayMs: number; // from the first reverted edit to the restore
};

// `revs` must be oldest first.
export function findRestores(title: string, revs: Rev[]): Restore[] {
  const out: Restore[] = [];
  const lastSeen = new Map<string, number>(); // sha1 -> latest index
  revs.forEach((r, i) => {
    if (r.sha1) {
      const j = lastSeen.get(r.sha1);
      if (j !== undefined && j < i - 1) {
        out.push({
          title,
          restore: r,
          restoredTo: revs[j],
          firstReverted: revs[j + 1],
          lastReverted: revs[i - 1],
          revertedCount: i - j - 1,
          delayMs: Date.parse(r.timestamp) - Date.parse(revs[j + 1].timestamp),
        });
      }
      lastSeen.set(r.sha1, i);
    }
  });
  return out;
}

export function diffUrl(from: number, to: number) {
  return `https://en.wikipedia.org/w/index.php?diff=${to}&oldid=${from}`;
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

// Turns wikitext links in an edit summary into plain text:
// [[Special:Contributions/X|X]] -> X, [[Page]] -> Page, /* Section */ -> Section:
export function plainComment(c = "") {
  return c
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\/\*\s*(.*?)\s*\*\//g, "$1:")
    .replace(/\s+/g, " ")
    .trim();
}

// Possible edit war: three or more exact restores on one page within 24 hours
// (Wikipedia's three-revert rule draws the line at more than three per editor).
export function editWarPages(restores: Restore[]): Map<string, number> {
  const byPage = new Map<string, number[]>();
  for (const r of restores) byPage.set(r.title, [...(byPage.get(r.title) ?? []), Date.parse(r.restore.timestamp)]);
  const out = new Map<string, number>();
  for (const [title, times] of byPage) {
    times.sort((x, y) => x - y);
    let best = 0;
    for (let i = 0, j = 0; i < times.length; i++) {
      while (times[i] - times[j] > 24 * 3600 * 1000) j++;
      best = Math.max(best, i - j + 1);
    }
    if (best >= 3) out.set(title, best);
  }
  return out;
}
