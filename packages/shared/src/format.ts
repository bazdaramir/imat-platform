/**
 * The ONLY place where numbers and dates are formatted for display (§3.5).
 * Always explicit Latin locales: numbers en-US, dates en-GB ("14 Nov 2026, 08:00").
 */
export const DEFAULT_TIME_ZONE = 'Asia/Tehran';

const numberFormatters = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}:${max}`;
  let f = numberFormatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
      numberingSystem: 'latn',
    });
    numberFormatters.set(key, f);
  }
  return f;
}

export function formatNumber(value: number, maxFractionDigits = 2): string {
  if (!Number.isFinite(value)) return '–';
  return nf(0, maxFractionDigits).format(value);
}

/** Scores always show exactly 2 decimals, e.g. 42.70, -0.40. */
export function formatScore(value: number): string {
  if (!Number.isFinite(value)) return '–';
  return nf(2, 2).format(value);
}

/** `ratio` is a fraction (0.455 → "45.5%"). */
export function formatPercent(ratio: number, maxFractionDigits = 1): string {
  if (!Number.isFinite(ratio)) return '–';
  return `${nf(0, maxFractionDigits).format(ratio * 100)}%`;
}

type DateInput = Date | string | number;
function toDate(d: DateInput): Date {
  return d instanceof Date ? d : new Date(d);
}

function parts(date: Date, timeZone: string, opts: Intl.DateTimeFormatOptions) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone, numberingSystem: 'latn', ...opts });
  const out: Record<string, string> = {};
  for (const p of f.formatToParts(date)) out[p.type] = p.value;
  return out;
}

/** "14 Nov 2026" */
export function formatDate(date: DateInput, timeZone: string = DEFAULT_TIME_ZONE): string {
  const p = parts(toDate(date), timeZone, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${p.day} ${p.month} ${p.year}`;
}

/** "08:00" (24h) */
export function formatTime(date: DateInput, timeZone: string = DEFAULT_TIME_ZONE): string {
  const p = parts(toDate(date), timeZone, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `${p.hour}:${p.minute}`;
}

/** Short time-zone label, e.g. "GMT+3:30" for Asia/Tehran, "CET" for Europe/Rome. */
export function formatTimeZoneLabel(date: DateInput, timeZone: string = DEFAULT_TIME_ZONE): string {
  const p = parts(toDate(date), timeZone, { timeZoneName: 'short' });
  return p.timeZoneName ?? timeZone;
}

/** "14 Nov 2026, 08:00 GMT+3:30" — always with an explicit time-zone label. */
export function formatDateTime(
  date: DateInput,
  timeZone: string = DEFAULT_TIME_ZONE,
  opts: { showTimeZone?: boolean } = {},
): string {
  const d = toDate(date);
  if (Number.isNaN(d.getTime())) return '–';
  const base = `${formatDate(d, timeZone)}, ${formatTime(d, timeZone)}`;
  return opts.showTimeZone === false ? base : `${base} ${formatTimeZoneLabel(d, timeZone)}`;
}

/** Countdown style: "1:39:59" or "39:59". Negative values clamp to 0. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Human style: "1 h 40 min", "45 min", "30 s". */
export function formatDurationHuman(ms: number): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60000);
  if (totalMin === 0) return `${Math.floor(Math.max(0, ms) / 1000)} s`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// Kept apart from the registration schemas: the public page needs only this, not the phone-number library.
export const irrToToman = (irr: number): number => Math.round(irr / 10);

/** "2,450,000 Toman" — Latin digits, thousands separators. */
export function formatToman(irr: number): string {
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(irrToToman(irr))} Toman`;
}
