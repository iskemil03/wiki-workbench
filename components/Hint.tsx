import Link from "next/link";

// A short, jargon-free explanation shown under each tool's title.
export default function Hint({ children, anchor }: { children: React.ReactNode; anchor: string }) {
  return (
    <p className="hint">
      <strong>In a nutshell:</strong> {children}{" "}
      <Link href={`/help#${anchor}`}>More in Help →</Link>
    </p>
  );
}
