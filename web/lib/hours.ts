type HourCount = { hour: number; visits: number };

const ENOUGH_VISITS = 10; // before that, the busiest hours mean little

const countPerHour = (hours: HourCount[]) => {
  const counts = new Map(hours.map((h) => [h.hour, h.visits]));
  return (hour: number) => counts.get(hour) ?? 0;
};

/** One bar per hour, also for the hours in between without visits. */
export function hourBars(hours: HourCount[]) {
  const count = countPerHour(hours);
  const start = Math.min(7, ...hours.map((h) => h.hour));
  const end = Math.max(17, ...hours.map((h) => h.hour));
  return Array.from({ length: end - start + 1 }, (_, i) => ({
    label: `${start + i}u`,
    value: count(start + i),
  }));
}

/** The two hours in a row with the most visits, "8 en 10". Null with too few visits. */
export function busiestHours(hours: HourCount[]): string | null {
  if (hours.reduce((sum, h) => sum + h.visits, 0) < ENOUGH_VISITS) return null;
  const count = countPerHour(hours);
  const twoHours = (hour: number) => count(hour) + count(hour + 1);
  let busiest = 0;
  for (let hour = 1; hour < 23; hour++) {
    if (twoHours(hour) > twoHours(busiest)) busiest = hour;
  }
  return `${busiest} en ${busiest + 2}`;
}
