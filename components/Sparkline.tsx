// A small bar chart of daily values (e.g. pageviews). One series, one hue;
// each bar shows its date and value on hover.
export type DayValue = { date: string; views: number | null };

export default function Sparkline({
  data,
  height = 28,
  label,
}: {
  data: DayValue[];
  height?: number;
  label: string;
}) {
  if (data.length === 0) return <span className="muted">No data</span>;
  const max = Math.max(1, ...data.map((d) => d.views ?? 0));
  const w = 100 / data.length;
  return (
    <svg className="spark" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ height }}>
      {data.map((d, i) => {
        const v = d.views ?? 0;
        const h = Math.max(v > 0 ? 1 : 0, (v / max) * (height - 1));
        return (
          <g key={d.date}>
            <rect x={i * w} y={0} width={w} height={height} fill="transparent">
              <title>{`${d.date}: ${d.views === null ? "no data" : `${v.toLocaleString()} views`}`}</title>
            </rect>
            <rect x={i * w + w * 0.12} y={height - h} width={w * 0.76} height={h} rx={0.4} className="spark-bar" pointerEvents="none" />
          </g>
        );
      })}
    </svg>
  );
}

// Converts the Action API's prop=pageviews object ({ "2026-12-01": 123, ... }) into a sorted list.
export function toDays(pv?: Record<string, number | null>): DayValue[] {
  return Object.entries(pv ?? {})
    .map(([date, views]) => ({ date, views }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function totalViews(days: DayValue[]) {
  return days.reduce((sum, d) => sum + (d.views ?? 0), 0);
}
