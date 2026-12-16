import Link from "next/link";

// A plain-English explanation shown under each tool's title.
export default function Hint({ children, anchor }: { children: React.ReactNode; anchor: string }) {
  return (
    <p className="hint">
      <strong>In plain English:</strong> {children}{" "}
      <Link href={`/help#${anchor}`}>More in Help →</Link>
    </p>
  );
}
