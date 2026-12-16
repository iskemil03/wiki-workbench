import { wikiLink } from "@/lib/wiki";

// Pulls citations out of an article's rendered HTML and gives each one a key
// so the same source can be matched across articles.

export type Citation = { key: string; kind: "DOI" | "ISBN" | "URL"; label: string; url: string };

const IDENTIFIER_HOSTS = /(^|\.)(pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|jstor\.org|worldcat\.org|search\.worldcat\.org|arxiv\.org|semanticscholar\.org|api\.semanticscholar\.org|ui\.adsabs\.harvard\.edu|archive\.org)$/;

export function normalizeUrl(raw: string): string | null {
  let href = raw.trim();
  if (href.startsWith("//")) href = `https:${href}`;
  // Archived copies count as the original page.
  const archived = href.match(/^https?:\/\/(?:web\.)?archive\.org\/web\/[^/]+\/(.+)$/i);
  if (archived) href = archived[1].startsWith("http") ? archived[1] : `http://${archived[1]}`;
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/^(www\d?|m)\./, "");
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
  const query = u.searchParams.toString();
  const path = u.pathname.replace(/\/+$/, "");
  return `${host}${path}${query ? `?${query}` : ""}`;
}

function hostOf(href: string) {
  try {
    return new URL(href.startsWith("//") ? `https:${href}` : href).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function extractCitations(html: string): Citation[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out = new Map<string, Citation>();
  for (const li of doc.querySelectorAll("ol.references > li")) {
    const textEl = li.querySelector(".reference-text") ?? li;
    const label = (textEl.textContent ?? "").replace(/\s+/g, " ").replace(/^\^\s*/, "").trim().slice(0, 220);
    const links = [...li.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") ?? "");

    let cite: Citation | null = null;
    for (const href of links) {
      const doi = decodeURIComponent(href).match(/doi\.org\/(10\.\d{4,9}\/[^\s?#]+)/i);
      if (doi) {
        const id = doi[1].toLowerCase();
        cite = { key: `doi:${id}`, kind: "DOI", label, url: `https://doi.org/${doi[1]}` };
        break;
      }
    }
    if (!cite) {
      for (const href of links) {
        const isbn = href.match(/Special:BookSources\/([\dXx-]+)/);
        if (isbn) {
          const id = isbn[1].replace(/-/g, "").toUpperCase();
          cite = { key: `isbn:${id}`, kind: "ISBN", label, url: wikiLink(`Special:BookSources/${id}`) };
          break;
        }
      }
    }
    if (!cite) {
      for (const href of links) {
        if (!/^(https?:)?\/\//.test(href) || IDENTIFIER_HOSTS.test(hostOf(href)) && !/archive\.org\/web\//.test(href)) continue;
        if (/wikipedia\.org|wikidata\.org|wikimedia\.org/.test(hostOf(href))) continue;
        const norm = normalizeUrl(href);
        if (norm) {
          cite = { key: `url:${norm}`, kind: "URL", label, url: href.startsWith("//") ? `https:${href}` : href };
          break;
        }
      }
    }
    if (cite && !out.has(cite.key)) out.set(cite.key, cite);
  }
  return [...out.values()];
}
