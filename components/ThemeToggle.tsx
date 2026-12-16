"use client";

// Cycles Auto (follow the system) -> Light -> Dark. The choice is kept in this
// browser. The label is picked by CSS from the <html data-theme> attribute, so
// it is right on first paint.
export default function ThemeToggle() {
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Change color theme: auto, light or dark"
      onClick={() => {
        const root = document.documentElement;
        const next = root.dataset.theme === "light" ? "dark" : root.dataset.theme === "dark" ? "system" : "light";
        if (next === "system") {
          delete root.dataset.theme;
          localStorage.removeItem("ww-theme");
        } else {
          root.dataset.theme = next;
          localStorage.setItem("ww-theme", next);
        }
      }}
    >
      Theme: <span className="t-auto">Auto</span>
      <span className="t-light">Light</span>
      <span className="t-dark">Dark</span>
    </button>
  );
}
