import Link from "next/link";

const tools = [
  {
    href: "/stats",
    cls: "t-stats",
    icon: "St",
    name: "User & Admin Stats",
    blurb:
      "Edit counts by namespace and admin actions by type, with two equal-length periods side by side.",
    ready: true,
  },
  {
    href: "/page",
    cls: "t-page",
    icon: "Pi",
    name: "Page Inspector",
    blurb: "A health check for one page: top editors, how often edits get undone, protection history and daily readers.",
    ready: true,
  },
  {
    href: "/title-grep",
    cls: "t-grep",
    icon: "Tg",
    name: "Title Grep",
    blurb: "Match page titles with a pattern and preview a batch rename, with conflicts flagged.",
    ready: true,
  },
  {
    href: "/template-count",
    cls: "t-tc",
    icon: "Tc",
    name: "TemplateCount",
    blurb: "See which pages use one template, the other, or both, and export the list.",
    ready: true,
  },
  {
    href: "/listener",
    cls: "t-rc",
    icon: "Rc",
    name: "Recent Changes Listener",
    blurb: "Follow a few pages live and spot edits that restore an earlier version.",
    ready: true,
  },
  {
    href: "/sources",
    cls: "t-src",
    icon: "Sf",
    name: "Shared Source Finder",
    blurb: "Compare the citations of two to five articles and find the sources they share.",
    ready: true,
  },
];

const why = [
  {
    tool: "User & Admin Stats",
    href: "/stats",
    existing: "XTools Edit Counter",
    adds: "Two equal-length periods side by side, with the change in every count, instead of one period at a time.",
  },
  {
    tool: "Page Inspector",
    href: "/page",
    existing: "XTools Page History",
    adds: "Adds how often the page is vandalized and how fast it is fixed, next to its readers and protection history.",
  },
  {
    tool: "Title Grep",
    href: "/title-grep",
    existing: "Grep, CirrusSearch",
    adds: "Turns a list of matching titles into a rename preview that flags conflicts, then copies a ready move request.",
  },
  {
    tool: "TemplateCount",
    href: "/template-count",
    existing: "Toolforge TemplateCount",
    adds: "Shows which pages use one, the other, or both of two templates, not just a single number.",
  },
  {
    tool: "Recent Changes Listener",
    href: "/listener",
    existing: "Huggle",
    adds: "Follows only the pages you choose, shows each exact restore with both diffs and the time it took, and flags possible edit wars.",
  },
  {
    tool: "Shared Source Finder",
    href: "/sources",
    existing: "XTools Page History",
    adds: "Compares citations and cited websites across two to five articles instead of one article at a time.",
  },
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Wiki Workbench</h1>
        <p>
          Tools for Wikipedia editors, patrollers and administrators who work across many
          pages at once. Every tool reads public data live from Wikipedia, needs no account, and has a
          &ldquo;Try an example&rdquo; button.
        </p>
        <div className="hero-actions">
          <Link href="/stats" className="primary">
            Start with User &amp; Admin Stats
          </Link>
          <Link href="/help" className="ghost">
            New to Wikipedia jargon? Read the help
          </Link>
        </div>
      </section>
      <section className="cards">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className={`card ${t.cls}`}>
            <span className="card-icon" aria-hidden="true">
              {t.icon}
            </span>
            <h2>
              {t.name} {!t.ready && <span className="badge">Coming soon</span>}
            </h2>
            <p>{t.blurb}</p>
          </Link>
        ))}
      </section>
      <section className="panel why">
        <h2>Why Wiki Workbench?</h2>
        <p className="muted">
          Each tool starts from something editors already use and adds the step that is usually done by hand.
        </p>
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Existing tool</th>
              <th>What Wiki Workbench adds</th>
            </tr>
          </thead>
          <tbody>
            {why.map((w) => (
              <tr key={w.tool}>
                <td>
                  <Link href={w.href}>{w.tool}</Link>
                </td>
                <td>{w.existing}</td>
                <td>{w.adds}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          Works on any Wikimedia wiki (pick one at the top right), and the tools hand results to each other: send a
          page list to the Listener or the Source Finder in one click. No account and no database: everything is read
          live from the public API, and your recent searches and watch list stay in your own browser.
        </p>
      </section>
    </>
  );
}
