const TIME_ZONE = "Europe/Brussels";

const dateTime = new Intl.DateTimeFormat("nl-BE", {
  timeZone: TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

const time = new Intl.DateTimeFormat("nl-BE", { timeZone: TIME_ZONE, timeStyle: "medium" });

const offset = new Intl.DateTimeFormat("en", {
  timeZone: TIME_ZONE,
  timeZoneName: "longOffset",
});

export function formatDateTime(iso: string | null): string {
  return iso ? dateTime.format(new Date(iso)) : "nog nooit";
}

export function formatTime(iso: string): string {
  return time.format(new Date(iso));
}

export function formatPercent(value: number | null): string {
  return value === null ? "–" : `${Math.round(value * 100)}%`;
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
