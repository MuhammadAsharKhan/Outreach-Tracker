import type { LeadSummary } from "../types";

interface Props {
  summary: LeadSummary | null;
}

function formatRate(rate: number | null): string {
  if (rate === null) return "-";
  return `${Math.round(rate * 100)}%`;
}

export function Tiles({ summary }: Props) {
  const tiles = [
    { label: "Companies", value: summary ? String(summary.companies) : "-" },
    { label: "Messaged", value: summary ? String(summary.messaged) : "-" },
    { label: "Replied", value: summary ? String(summary.replied) : "-" },
    { label: "Reply rate", value: summary ? formatRate(summary.replyRate) : "-" },
    { label: "Follow-ups due", value: summary ? String(summary.followUpsDue) : "-" },
  ];

  return (
    <dl className="tiles" aria-label="Summary">
      {tiles.map((tile) => (
        <div className="tile" key={tile.label}>
          <dt>{tile.label}</dt>
          <dd>{tile.value}</dd>
        </div>
      ))}
    </dl>
  );
}
