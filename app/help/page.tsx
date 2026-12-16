import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Help · Wiki Workbench" };

const tools = [
  {
    id: "stats",
    name: "User & Admin Stats",
    what: "Shows a user's account summary (total edits, registration, first and latest edit, user groups), then compares two equal-length periods: edits by namespace, logged actions such as blocks and deletions, the most-edited pages, and when during the week they edit.",
    how: ["Type a username (without “User:”).", "Pick a From and To date. The previous period is worked out for you.", "Click Compare."],
    example: "Try an example loads the user Anomie for the last 30 days.",
    limits: "Loads up to 5,000 edits and 5,000 log entries per period. Busier accounts are marked “partial”.",
  },
  {
    id: "page",
    name: "Page Inspector",
    what: "A health check for one page: when and by whom it was created, edits per day, how many different editors work on it and how many edits are logged-out, how often edits are undone and how fast, current protection and protection history, top editors with bytes added, and daily readers for the last 60 days.",
    how: ["Type a page title.", "Click Inspect.", "Click an editor to open them in User Stats, or send the page to the Listener or Source Finder."],
    example: "Try an example inspects Earth.",
    limits: "Editor and revert figures cover the latest 500 edits. Three requests per page.",
  },
  {
    id: "title-grep",
    name: "Title Grep",
    what: "Finds every page whose title starts with a prefix and previews each one renamed. It flags new titles that already exist, several pages that would get the same title, renames that chain into another page in the batch, and invalid titles.",
    how: [
      "Pick the namespace (for example Template or Wikipedia).",
      "Simple mode: type the old prefix and the new prefix. Advanced mode: a regular expression and a replacement using $1, $2…",
      "Click Preview, then export a CSV or copy a ready-made Requested move request.",
    ],
    example: "Try an example renames Template:Cite w… to Template:Cite x… so you can see a mix of ready rows and conflicts.",
    limits: "Loads up to 5,000 titles and checks up to 500 new titles for conflicts. It never moves pages.",
  },
  {
    id: "template-count",
    name: "TemplateCount",
    what: "Counts the pages that use a template. With two templates it splits the pages into: both, only the first, only the second.",
    how: ["Type one or two template names.", "Search a whole namespace, or paste your own list of pages.", "Click a count to list those pages, and export them as CSV."],
    example: "Try an example checks eight cities and landmarks for Infobox settlement and Coord.",
    limits: "Namespace mode stops at 5,000 pages per template (very popular templates are marked partial). Pasted lists take up to 250 titles and are exact.",
  },
  {
    id: "listener",
    name: "Recent Changes Listener",
    what: "Watches up to 10 pages. It scans each page's last 50 edits for exact restores (reverts), shows who was reverted, by whom and how fast, flags pages that look like an edit war, and can follow Wikipedia's live edit feed.",
    how: [
      "Add pages one at a time, or click Try an example. Each page shows its protection and a 30-day readers sparkline.",
      "Read the Exact restores table and open the diffs. Keyboard: j/k move, r marks reviewed, o opens the restore, u opens what was undone.",
      "Click Start live feed to follow new edits. Turn on “Notify me” for a desktop notification when a new restore appears.",
    ],
    example: "Try an example watches Cristiano Ronaldo, Taylor Swift and Earth, which are often vandalized.",
    limits: "History scan covers the last 50 edits per page. While the live feed is on, your browser receives all English Wikipedia edits and filters them, so pause it when you are done.",
  },
  {
    id: "sources",
    name: "Shared Source Finder",
    what: "Reads the reference list of two to five articles and matches the same source across them by DOI, then ISBN, then web address. Archived copies on archive.org count as the original.",
    how: ["Type two to five article titles, one per line.", "Click Compare sources.", "Switch between Shared, Only one article and All, see the top shared websites, and export CSV."],
    example: "Try an example compares Apollo 11, Apollo 12 and Neil Armstrong.",
    limits: "Only citations in the article's reference list are counted. Sources with no DOI, ISBN or link cannot be matched.",
  },
];

const glossary = [
  ["Namespace", "Wikipedia groups pages by purpose: articles, talk pages, user pages, templates, project pages (“Wikipedia:”) and more. The namespace is the part before the colon in a title, such as Template: or Talk:."],
  ["Template", "A reusable piece of content, like the info box on the right of an article. Pages “use” or transclude a template to include it."],
  ["Transclusion", "Including one page inside another. Each page that includes a template counts as one transclusion."],
  ["Revert / exact restore", "Undoing one or more edits so the page goes back to an earlier version. An exact restore is a revert that brings the text back byte for byte, which the app detects by comparing content fingerprints."],
  ["Content hash (SHA-1)", "A fingerprint of a page's text. Two versions with the same fingerprint are identical."],
  ["Diff", "A side-by-side view of what changed between two versions of a page."],
  ["Edit war", "Two or more editors repeatedly undoing each other. Wikipedia's three-revert rule (3RR) forbids more than three reverts on one page in 24 hours."],
  ["Page protection", "A limit on who may edit a page. Semi-protected pages need an account a few days old; extended-confirmed needs 500 edits; fully protected pages need an administrator."],
  ["Logged action", "An action recorded in Wikipedia's public logs, such as a block, deletion, protection, page move or upload. Blocks, deletions and protections are admin-only."],
  ["User groups", "Extra permissions an account holds, such as sysop (administrator), rollbacker or template editor."],
  ["DOI / ISBN", "Permanent IDs for academic papers (DOI) and books (ISBN). They let the app match the same source even when articles cite it differently."],
  ["Regular expression", "A pattern for matching text. ^Cite w(.*)$ means “starts with Cite w, then anything”, and $1 in the replacement reuses that “anything”."],
  ["Pageviews", "How many times a page was read per day, from Wikimedia's public traffic statistics. Bots are filtered out."],
  ["Logged-out edits", "Edits made without an account, shown with an IP address or a temporary account name. They are a common source of vandalism, but also of many good fixes."],
  ["Requested move", "Wikipedia's process for asking the community to rename pages. Title Grep can copy a filled-in request for you."],
];

export default function HelpPage() {
  return (
    <div className="help">
      <h1>Help</h1>
      <p className="muted">
        How each tool works, what the Wikipedia terms mean, and how the app treats your data and Wikipedia&apos;s
        servers.
      </p>
      <nav className="toc">
        {tools.map((t) => (
          <a key={t.id} href={`#${t.id}`}>
            {t.name}
          </a>
        ))}
        <a href="#wikis">Other wikis</a>
        <a href="#glossary">Glossary</a>
        <a href="#data">Your data and Wikipedia&apos;s servers</a>
      </nav>

      {tools.map((t) => (
        <section key={t.id} id={t.id}>
          <h2>{t.name}</h2>
          <p>{t.what}</p>
          <ol>
            {t.how.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ol>
          <p className="muted">
            <strong>Example:</strong> {t.example}
            <br />
            <strong>Limits:</strong> {t.limits}
          </p>
          <Link href={`/${t.id}`}>Open {t.name} →</Link>
        </section>
      ))}

      <section id="glossary">
        <h2>Glossary</h2>
        <dl>
          {glossary.map(([term, def]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{def}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="wikis">
        <h2>Using other wikis</h2>
        <p>
          The menu at the top right switches every tool to another Wikimedia wiki: other language Wikipedias, Wiktionary,
          Wikivoyage, Commons, Meta-Wiki or MediaWiki.org, or type any Wikimedia address under &ldquo;Other&rdquo;. Your
          choice is remembered, and shared links carry it. The example buttons use English Wikipedia pages, so they may
          find nothing on other wikis.
        </p>
      </section>

      <section id="data">
        <h2>Your data and Wikipedia&apos;s servers</h2>
        <ul>
          <li>There is no account and no database. Everything is read live from Wikipedia&apos;s public API.</li>
          <li>
            Recent searches, the Listener&apos;s watch list, review marks and your theme choice are saved only in this
            browser. Each tool has a Clear button.
          </li>
          <li>
            Searches can be shared: the page address holds the inputs, and the Copy link button copies it.
          </li>
          <li>
            The app follows Wikimedia&apos;s{" "}
            <a href="https://www.mediawiki.org/wiki/API:Etiquette" target="_blank" rel="noreferrer">
              API etiquette
            </a>
            : one request at a time, a pause between requests, backing off when servers are busy, a 10-minute cache,
            and a name that identifies the tool.
          </li>
          <li>The app never edits Wikipedia. Renames, reverts and reviews are still done on Wikipedia itself.</li>
        </ul>
      </section>
    </div>
  );
}
