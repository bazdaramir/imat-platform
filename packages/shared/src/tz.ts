/**
 * Time-zone helpers for exam windows. Admins type wall-clock times in the exam's display time zone
 * (`<input type="datetime-local">` → "2026-11-20T08:00"); the API stores UTC.
 */
import { formatDate, formatTime, formatTimeZoneLabel } from './format';

function wallParts(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(date)) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return p as {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  };
}

/** Offset of `timeZone` from UTC at `date`, in minutes (Tehran → 210). */
export function tzOffsetMinutes(date: Date, timeZone: string): number {
  const p = wallParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-11-20T08:00" in `timeZone` → UTC Date. DST-safe (re-checks the offset at the result). */
export function zonedWallTimeToUtc(wall: string, timeZone: string): Date {
  const m = WALL_RE.exec(wall);
  if (!m) throw new Error(`Invalid wall time "${wall}" (expected YYYY-MM-DDTHH:mm)`);
  const [, y, mo, d, h, mi] = m.map(Number) as number[];
  const guess = Date.UTC(y!, mo! - 1, d!, h!, mi!);
  const off1 = tzOffsetMinutes(new Date(guess), timeZone);
  let ts = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(new Date(ts), timeZone);
  if (off2 !== off1) ts = guess - off2 * 60000;
  return new Date(ts);
}

/** UTC → "2026-11-20T08:00" in `timeZone` (value for datetime-local inputs). */
export function utcToZonedWallTime(date: Date | string, timeZone: string): string {
  const p = wallParts(date instanceof Date ? date : new Date(date), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** "20 Nov 2026, 08:00 – 22:00 GMT+3:30" (or two full dates when the window spans days). */
export function formatWindow(start: Date | string, end: Date | string, timeZone: string): string {
  const s = new Date(start);
  const e = new Date(end);
  const sameDay = formatDate(s, timeZone) === formatDate(e, timeZone);
  const tz = formatTimeZoneLabel(e, timeZone);
  return sameDay
    ? `${formatDate(s, timeZone)}, ${formatTime(s, timeZone)} – ${formatTime(e, timeZone)} ${tz}`
    : `${formatDate(s, timeZone)}, ${formatTime(s, timeZone)} – ${formatDate(e, timeZone)}, ${formatTime(e, timeZone)} ${tz}`;
}
