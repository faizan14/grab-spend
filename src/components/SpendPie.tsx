"use client";

import { formatThb, labelType } from "@/lib/format";
import type { TypeBreakdown } from "@/lib/types";

const COLORS = [
  "#7cffb2",
  "#00b14f",
  "#d4b35a",
  "#5ec8ff",
  "#c084fc",
  "#ff9f7a",
  "#94a3b8",
];

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polar(cx, cy, r, endAngle);
  const end = polar(cx, cy, r, startAngle);
  const large = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${large} 0 ${end.x} ${end.y} Z`;
}

export function SpendPie({ breakdown }: { breakdown: TypeBreakdown[] }) {
  const total = breakdown.reduce((s, b) => s + b.amount, 0);
  if (total <= 0 || breakdown.length === 0) {
    return <p className="muted">No spend in this period.</p>;
  }

  const cx = 100;
  const cy = 100;
  const r = 88;
  let angle = 0;
  const slices = breakdown.map((row, i) => {
    const sweep = (row.amount / total) * 360;
    const start = angle;
    const end = angle + Math.max(sweep, breakdown.length === 1 ? 359.99 : 0.01);
    angle += sweep;
    return {
      ...row,
      start,
      end,
      color: COLORS[i % COLORS.length],
      pct: (row.amount / total) * 100,
    };
  });

  return (
    <div className="pie-layout">
      <svg
        className="pie-svg"
        viewBox="0 0 200 200"
        role="img"
        aria-label="Spend by type"
      >
        {slices.map((s) => (
          <path
            key={s.type}
            d={arcPath(cx, cy, r, s.start, s.end)}
            fill={s.color}
            className="pie-slice"
          >
            <title>
              {labelType(s.type)}: {formatThb(s.amount)} ({s.pct.toFixed(0)}%)
            </title>
          </path>
        ))}
        <circle cx={cx} cy={cy} r={48} className="pie-hole" />
        <text x={cx} y={cy - 4} textAnchor="middle" className="pie-center-label">
          Total
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" className="pie-center-value">
          {formatThb(total)}
        </text>
      </svg>
      <ul className="pie-legend">
        {slices.map((s) => (
          <li key={s.type}>
            <span className="pie-swatch" style={{ background: s.color }} />
            <span className="pie-legend-label">{labelType(s.type)}</span>
            <span className="pie-legend-meta">
              {formatThb(s.amount)} · {s.pct.toFixed(0)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
