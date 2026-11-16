import { formatNumber } from '@imat/shared';

/** Tiny dependency-free SVG charts (Latin digits, LTR, theme colours via CSS variables). */

export interface BarDatum {
  label: string;
  value: number; // 0–100
  compare?: number | null; // average of everyone, 0–100
}

export function BarChart({ data, label }: { data: BarDatum[]; label: string }) {
  const row = 34;
  const left = 120;
  const width = 560;
  const h = data.length * row + 8;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${h}`}
      className="w-full"
      data-testid="bar-chart"
    >
      {data.map((d, i) => {
        const y = i * row + 4;
        const w = ((width - left - 50) * Math.max(0, Math.min(100, d.value))) / 100;
        const cw =
          d.compare === null || d.compare === undefined
            ? null
            : ((width - left - 50) * Math.max(0, Math.min(100, d.compare))) / 100;
        return (
          <g key={d.label}>
            <text x={0} y={y + 14} className="fill-ink text-[12px]">
              {d.label.length > 18 ? `${d.label.slice(0, 17)}…` : d.label}
            </text>
            <rect
              x={left}
              y={y}
              width={width - left - 50}
              height={12}
              rx={3}
              className="fill-surface-sunken"
            />
            <rect
              x={left}
              y={y}
              width={Math.max(0, w)}
              height={12}
              rx={3}
              className="fill-brand-600"
            />
            {cw !== null ? (
              <rect x={left + cw - 1} y={y - 3} width={2.5} height={18} className="fill-warning" />
            ) : null}
            <text x={width - 44} y={y + 11} className="fill-ink-muted text-[12px]">
              {formatNumber(d.value, 1)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface PointDatum {
  label: string;
  value: number; // 0–100
}

export function LineChart({ data, label }: { data: PointDatum[]; label: string }) {
  const w = 560;
  const h = 200;
  const padL = 34;
  const padB = 28;
  const plotW = w - padL - 16;
  const plotH = h - padB - 14;
  const x = (i: number) => padL + (data.length === 1 ? plotW / 2 : (plotW * i) / (data.length - 1));
  const y = (v: number) => 8 + plotH - (plotH * Math.max(0, Math.min(100, v))) / 100;
  const path = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`)
    .join(' ');
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      className="w-full"
      data-testid="line-chart"
    >
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line x1={padL} x2={w - 16} y1={y(g)} y2={y(g)} className="stroke-line" strokeWidth={1} />
          <text x={padL - 6} y={y(g) + 4} textAnchor="end" className="fill-ink-faint text-[10px]">
            {g}
          </text>
        </g>
      ))}
      <path
        d={path}
        className="fill-none stroke-brand-600"
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
      {data.map((d, i) => (
        <g key={`${d.label}-${i}`}>
          <circle cx={x(i)} cy={y(d.value)} r={4} className="fill-brand-600" />
          <text x={x(i)} y={h - 10} textAnchor="middle" className="fill-ink-muted text-[10px]">
            {d.label.length > 12 ? `${d.label.slice(0, 11)}…` : d.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
