import Link from "next/link";

const tools = [
  {
    href: "/stats",
    name: "User & Admin Stats",
    blurb:
      "Edit counts by namespace and admin actions by type, with two equal-length periods side by side.",
    ready: true,
  },
  {
    href: "/title-grep",
    name: "Title Grep",
    blurb: "Match page titles with a pattern and preview a batch rename, with conflicts flagged.",
    ready: false,
  },
  {
    href: "/template-count",
    name: "TemplateCount",
    blurb: "See which pages use one template, the other, or both, and export the list.",
    ready: false,
  },
  {
    href: "/listener",
    name: "Recent Changes Listener",
    blurb: "Follow a few pages live and spot edits that restore an earlier version.",
    ready: false,
  },
  {
    href: "/sources",
    name: "Shared Source Finder",
    blurb: "Compare the citations of two to five articles and find the sources they share.",
    ready: false,
  },
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Wiki Workbench</h1>
        <p>
          Tools for English Wikipedia editors, patrollers and administrators who work across many
          pages at once.
        </p>
      </section>
      <section className="cards">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className="card">
            <h2>
              {t.name} {!t.ready && <span className="badge">Coming soon</span>}
            </h2>
            <p>{t.blurb}</p>
          </Link>
        ))}
      </section>
    </>
  );
}
