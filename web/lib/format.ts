const TIME_ZONE = "Europe/Brussels";

const LOCALE = "nl-BE";

const clock = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, timeStyle: "short" });

const time = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, timeStyle: "medium" });

const offset = new Intl.DateTimeFormat("en", {
  timeZone: TIME_ZONE,
  timeZoneName: "longOffset",
});

const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, dateStyle: "short" });

const list = new Intl.ListFormat(LOCALE);

/** "17:02:11" */
export function formatTime(iso: string): string {
  return time.format(new Date(iso));
}

/** "17:02" */
export function formatClock(moment: string | Date): string {
  return clock.format(new Date(moment));
}

/** The day in Belgium, such as "2026-12-22". */
export function dayOf(moment: string | Date): string {
  return isoDay.format(new Date(moment));
}

/** 0 for today, 1 for yesterday. Only use this while handling a request. */
export function daysAgo(day: string): number {
  return Math.round((Date.parse(dayOf(new Date())) - Date.parse(day)) / 86_400_000);
}

/** "zondag 28 februari", with the year when it isn't this year. */
export function formatDay(day: string, weekday = true): string {
  const thisYear = day.slice(0, 4) === dayOf(new Date()).slice(0, 4);
  return new Date(day).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    weekday: weekday ? "long" : undefined,
    day: "numeric",
    month: "long",
    year: thisYear ? undefined : "numeric",
  });
}

/** "23 feb", with the year when it isn't this year. */
export function formatShortDay(day: string): string {
  const thisYear = day.slice(0, 4) === dayOf(new Date()).slice(0, 4);
  return new Date(day).toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: thisYear ? undefined : "numeric",
  });
}

/** "vandaag", "gisteren" or "26 februari" */
export function formatRecentDay(day: string): string {
  return ["vandaag", "gisteren"][daysAgo(day)] ?? formatDay(day, false);
}

/** "vandaag, 17:02", inside a sentence */
export function formatRecentMoment(iso: string): string {
  return `${formatRecentDay(dayOf(iso))}, ${formatClock(iso)}`;
}

/** "Vandaag, 17:02" */
export function formatMoment(iso: string | null): string {
  return iso ? capitalize(formatRecentMoment(iso)) : "Nog nooit";
}

/** Whether something happened in the last three hours. The worker runs every hour in the daytime. */
export function isRecent(iso: string): boolean {
  return Date.now() - Date.parse(iso) < 3 * 3_600_000;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "koolmees, vink en merel" */
export function formatList(items: string[]): string {
  return list.format(items);
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function formatPercent(value: number | null): string {
  return value === null ? "–" : `${Math.round(value * 100)}%`;
}

/** The day a number of days later, or earlier when negative. */
export function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
}

/** Turn "2026-12-22" into the moment that day starts in Belgium, or null. */
export function startOfDay(day: string, addDays = 0): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  // JavaScript turns 30 February into 2 March; refuse that.
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  date.setUTCDate(date.getUTCDate() + addDays);
  const zone = offset.formatToParts(date).find((p) => p.type === "timeZoneName");
  const [, sign, hours] = zone?.value.match(/GMT([+-])(\d{2})/) ?? [null, "+", "0"];
  date.setUTCHours(date.getUTCHours() - Number(`${sign}${hours}`));
  return date.toISOString();
}
