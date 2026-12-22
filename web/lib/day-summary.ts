import type { Visit } from "./data";
import { daysAgo, formatClock, formatDay, plural } from "./format";
import { sunTimes } from "./sun";

const MINUTE = 60_000;

export const TODAY_TITLE = "Vandaag in 't voederhuisje";

/** "24 minuten voor zonsopkomst" */
export function comparedWithSunrise(moment: Date, sunrise: Date): string {
  const minutes = Math.round((moment.getTime() - sunrise.getTime()) / MINUTE);
  if (minutes === 0) return "precies bij zonsopkomst";
  const size = Math.abs(minutes);
  const amount = size < 90 ? plural(size, "minuut", "minuten") : `${Math.round(size / 60)} uur`;
  return `${amount} ${minutes < 0 ? "voor" : "na"} zonsopkomst`;
}

/** Title and introduction above the branch. The visits are of one day, oldest first. */
export function describeDay(day: string, visits: Visit[]): { title: string; intro: string } {
  const [first] = visits;
  const start = new Date(first.startedAt);
  const names = new Set(visits.flatMap((v) => v.cover.species.map((s) => s.name)));
  const [main] = first.cover.species;
  const moment = `om ${formatClock(start)}, ${comparedWithSunrise(start, sunTimes(day).sunrise)}`;

  const isToday = daysAgo(day) <= 0;
  const when = daysAgo(day) === 1 ? "Gisteren" : `Op ${formatDay(day)}`;
  const lead = isToday ? "" : `Vandaag kwam er nog geen vogel langs. ${when}: `;
  const title = isToday ? TODAY_TITLE : "De laatste vogels in 't voederhuisje";

  if (visits.length === 1) {
    return { title, intro: `${lead}1 bezoek, van een ${main?.name ?? "onbekende vogel"}, ${moment}.` };
  }
  const by = names.size ? plural(names.size, "soort", "soorten") : "onbekende vogels";
  const who = main ? `De ${main.name}` : "Een onbekende vogel";
  return {
    title,
    intro: `${lead}${visits.length} bezoeken van ${by}. ${who} was er als eerste, ${moment}.`,
  };
}
