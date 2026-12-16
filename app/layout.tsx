import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wiki Workbench",
  description: "A toolbox for English Wikipedia editors",
};

const nav = [
  { href: "/stats", label: "User & Admin Stats" },
  { href: "/title-grep", label: "Title Grep" },
  { href: "/template-count", label: "TemplateCount" },
  { href: "/listener", label: "Recent Changes Listener" },
  { href: "/sources", label: "Shared Source Finder" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            Wiki Workbench
          </Link>
          <nav>
            {nav.map((n) => (
              <Link key={n.href} href={n.href}>
                {n.label}
              </Link>
            ))}
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <p>Made for MIS325</p>
          <p className="muted">
            Uses public data from English Wikipedia. Not affiliated with the Wikimedia Foundation.
          </p>
        </footer>
      </body>
    </html>
  );
}
