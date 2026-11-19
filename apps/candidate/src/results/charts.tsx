import { useId } from 'react';
import { formatNumber } from '@imat/shared';
import { cn } from '@imat/ui';

/** Small dependency-free SVG charts (Latin digits, LTR, theme colours via CSS variables). */

export interface BarDatum {
  label: string;
  value: number; // 0–100
  compare?: number | null; // average of everyone, 0–100
}

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** One row per section/topic: your % correct, with the average of everyone as a marker. Bars fill on reveal. */
export function BarChart({ data, label }: { data: BarDatum[]; label: string }) {
  return (
    <ul role="img" aria-label={label} className="space-y-3" data-testid="bar-chart">
      {data.map((d, i) => (
        <li key={`${d.label}-${i}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium text-ink">{d.label}</span>
            <span className="tabular shrink-0 text-ink-muted">
              {formatNumber(d.value, 1)}%
              {d.compare !== null && d.compare !== undefined ? (
                <span className="text-xs text-ink-faint"> · avg {formatNumber(d.compare, 0)}%</span>
              ) : null}
            </span>
          </div>
          <div className="relative h-3 overflow-hidden rounded-full bg-surface-sunken">
            <div
              className={cn(
                'bar-grow h-full rounded-full',
                d.value >= 70 ? 'bg-success' : d.value >= 40 ? 'bg-brand-600' : 'bg-warning',
              )}
              style={{
                ['--w' as string]: `${clamp(d.value)}%`,
                transitionDelay: `${200 + i * 90}ms`,
              }}
            />
            {d.compare !== null && d.compare !== undefined ? (
              <span
                aria-hidden
                className="absolute top-0 h-full w-[3px] rounded-full bg-accent-500"
                style={{ left: `calc(${clamp(d.compare)}% - 1px)` }}
              />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Big round gauge: share of the maximum score. */
export function ScoreRing({
  percent,
  size = 132,
  children,
  light = false,
}: {
  percent: number;
  size?: number;
  children?: React.ReactNode;
  light?: boolean;
}) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const off = c * (1 - clamp(percent) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          className={light ? 'stroke-white/20' : 'stroke-surface-sunken'}
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          className={cn('ring', light ? 'stroke-white' : 'stroke-brand-600')}
          style={{ ['--off' as string]: String(off), strokeDashoffset: undefined }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/** Correct / wrong / blank as one stacked bar with a legend. */
export function AnswerSplit({
  correct,
  wrong,
  blank,
  labels,
}: {
  correct: number;
  wrong: number;
  blank: number;
  labels: { correct: string; wrong: string; blank: string };
}) {
  const total = Math.max(1, correct + wrong + blank);
  const parts = [
    { n: correct, cls: 'bg-success', label: labels.correct, id: 'correct' },
    { n: wrong, cls: 'bg-danger', label: labels.wrong, id: 'wrong' },
    { n: blank, cls: 'bg-ink-faint/40', label: labels.blank, id: 'blank' },
  ];
  return (
    <div data-testid="answer-split">
      <div className="flex h-4 overflow-hidden rounded-full bg-surface-sunken">
        {parts.map((p, i) =>
          p.n > 0 ? (
            <div
              key={p.id}
              className={cn('bar-grow h-full', p.cls)}
              style={{
                ['--w' as string]: `${(p.n / total) * 100}%`,
                transitionDelay: `${250 + i * 150}ms`,
              }}
            />
          ) : null,
        )}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {parts.map((p) => (
          <div key={p.id} className="rounded-lg bg-surface-muted px-2 py-2">
            <dd className="tabular text-xl font-semibold text-ink">{p.n}</dd>
            <dt className="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
              <span className={cn('h-2 w-2 rounded-full', p.cls)} aria-hidden /> {p.label}
            </dt>
          </div>
        ))}
      </dl>
    </div>
  );
}

export interface PointDatum {
  label: string;
  value: number; // 0–100
}

/** Score trend with a soft area under the line and the value on every point. */
export function LineChart({ data, label }: { data: PointDatum[]; label: string }) {
  const gid = useId().replace(/:/g, '');
  const w = 560;
  const h = 210;
  const padL = 34;
  const padB = 30;
  const plotW = w - padL - 20;
  const plotH = h - padB - 22;
  const x = (i: number) => padL + (data.length === 1 ? plotW / 2 : (plotW * i) / (data.length - 1));
  const y = (v: number) => 16 + plotH - (plotH * clamp(v)) / 100;
  const line = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`)
    .join(' ');
  const every = Math.max(1, Math.ceil(data.length / 8));
  const showValues = data.length <= 12;
  const area = `${line} L${x(data.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      className="w-full"
      data-testid="line-chart"
    >
      <defs>
        <linearGradient id={`area-${gid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="rgb(var(--brand-600))" stopOpacity="0.25" />
          <stop offset="100%" stopColor="rgb(var(--brand-600))" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line
            x1={padL}
            x2={w - 20}
            y1={y(g)}
            y2={y(g)}
            className="stroke-line"
            strokeDasharray="3 4"
            strokeWidth={1}
          />
          <text x={padL - 6} y={y(g) + 4} textAnchor="end" className="fill-ink-faint text-[10px]">
            {g}
          </text>
        </g>
      ))}
      <path d={area} fill={`url(#area-${gid})`} />
      <path
        d={line}
        className="fill-none stroke-brand-600"
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {data.map((d, i) => (
        <g key={`${d.label}-${i}`}>
          <title>{`${d.label}: ${formatNumber(d.value, 1)}%`}</title>
          <circle
            cx={x(i)}
            cy={y(d.value)}
            r={showValues ? 5 : 3.5}
            className="fill-surface stroke-brand-600"
            strokeWidth={2.5}
          />
          {showValues ? (
            <text
              x={x(i)}
              y={y(d.value) - 10}
              textAnchor="middle"
              className="fill-ink text-[10px] font-semibold"
            >
              {formatNumber(d.value, 0)}%
            </text>
          ) : null}
          {i % every === 0 ? (
            <text x={x(i)} y={h - 10} textAnchor="middle" className="fill-ink-muted text-[10px]">
              {d.label.length > 12 ? `${d.label.slice(0, 11)}…` : d.label}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
