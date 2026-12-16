import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import ThemeToggle from "@/components/ThemeToggle";
import WikiSwitcherSlot from "@/components/WikiSwitcherSlot";

export const metadata: Metadata = {
  title: "Wiki Workbench",
  description: "A toolbox for English Wikipedia editors",
};

const nav = [
  { href: "/stats", label: "User Stats" },
  { href: "/page", label: "Page Inspector" },
  { href: "/title-grep", label: "Title Grep" },
  { href: "/template-count", label: "TemplateCount" },
  { href: "/listener", label: "Listener" },
  { href: "/sources", label: "Sources" },
  { href: "/help", label: "Help" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Applies a saved light/dark choice before the page paints, so it never flashes. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("ww-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`,
          }}
        />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <header className="site-header">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden="true">
              W
            </span>
            Wiki Workbench
          </Link>
          <nav aria-label="Tools">
            {nav.map((n) => (
              <Link key={n.href} href={n.href}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="header-tools">
            <WikiSwitcherSlot />
            <ThemeToggle />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <p>Made for MIS325</p>
          <p className="muted">
            Uses public data from Wikimedia wikis. Not affiliated with the Wikimedia Foundation.
          </p>
        </footer>
      </body>
    </html>
  );
}
