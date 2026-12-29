const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function dateFromKey(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

export function addDaysKey(dateKey: string, days: number): string {
  const date = dateFromKey(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayIndex(dateKey: string): number {
  return dateFromKey(dateKey).getUTCDay();
}

export function weekdayLetter(dateKey: string): string {
  return WEEKDAY_LETTERS[weekdayIndex(dateKey)];
}

export function dayNumber(dateKey: string): string {
  return String(dateFromKey(dateKey).getUTCDate());
}

export function formatMonthDay(dateKey: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(dateFromKey(dateKey));
}

export function formatDayLong(dateKey: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(dateFromKey(dateKey));
}

export function formatWeekdayLong(dateKey: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(dateFromKey(dateKey));
}

export function formatSceneDay(dateKey: string, isToday: boolean): string {
  const date = dateFromKey(dateKey);
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
  return isToday ? `Today · ${short}` : short;
}

export function formatWeekRange(startKey: string, endKey: string): string {
  const start = dateFromKey(startKey);
  const end = dateFromKey(endKey);
  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(startYear !== endYear ? { year: 'numeric' } : {}),
  });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

export function countLabel(count: number): string {
  return count > 9 ? '9+' : String(count);
}
