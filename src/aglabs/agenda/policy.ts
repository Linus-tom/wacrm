export type Shift = { day: number; opens: string; closes: string };
export type SchedulingPolicy = {
  timeZone: string;
  durationMinutes: number;
  stepMinutes: number;
  shifts: Shift[];
};
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function integer(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}
export function parsePolicy(value: unknown): SchedulingPolicy | null {
  if (!object(value)) return null;
  const { timeZone, durationMinutes, stepMinutes, shifts } = value;
  if (
    typeof timeZone !== 'string' ||
    timeZone.length > 80 ||
    !/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+)$/.test(timeZone) ||
    !integer(durationMinutes, 5, 480) ||
    !integer(stepMinutes, 5, 120) ||
    !Array.isArray(shifts) ||
    shifts.length > 28
  )
    return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    return null;
  }
  const sorted: Shift[] = [];
  for (const s of shifts as unknown[]) {
    if (!object(s)) return null;
    const { day, opens, closes } = s;
    if (
      !integer(day, 1, 7) ||
      typeof opens !== 'string' ||
      !clock.test(opens) ||
      typeof closes !== 'string' ||
      !(clock.test(closes) || closes === '24:00') ||
      opens >= closes
    )
      return null;
    sorted.push({ day, opens, closes });
  }
  sorted.sort(
    (a, b) =>
      a.day - b.day || (a.opens < b.opens ? -1 : a.opens > b.opens ? 1 : 0)
  );
  if (
    sorted.some(
      (s, i) => sorted[i - 1]?.day === s.day && sorted[i - 1].closes > s.opens
    )
  )
    return null;
  return { timeZone, durationMinutes, stepMinutes, shifts: sorted };
}
const DAY = 86_400_000;

export function civilDate(value: string): number | null {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && civilKey(ms) === value ? ms : null;
}
export function civilKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}
export function addDays(ms: number, days: number) {
  return ms + DAY * days;
}
export function isoDay(ms: number) {
  return ((new Date(ms).getUTCDay() + 6) % 7) + 1;
}
export function monday(ms: number) {
  return addDays(ms, 1 - isoDay(ms));
}
export function dateInZone(ms: number, timeZone: string) {
  return zonedDateFormatter(timeZone)(ms);
}
function zonedDateFormatter(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (ms: number) => {
    const parts = formatter.formatToParts(ms);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
}

/** Resolve the first instant on or after the civil date. Handles 23/25h days,
 * offset changes at midnight and an entirely skipped civil date. */
export function dayBoundary(day: number, timeZone: string) {
  if (!Number.isFinite(day)) throw new RangeError('Invalid day');
  if (timeZone === 'UTC') return day;
  const target = civilKey(day);
  const localDay = zonedDateFormatter(timeZone);
  let low = addDays(day, -2);
  let high = addDays(day, 2);
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2);
    if (localDay(mid) < target) low = mid;
    else high = mid;
  }
  return high;
}
