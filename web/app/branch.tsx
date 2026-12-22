import Image from "next/image";
import Link from "next/link";
import { birdArt } from "@/lib/bird-art";
import type { Visit } from "@/lib/data";
import { dayOf, formatClock, startOfDay } from "@/lib/format";
import { sunTimes } from "@/lib/sun";
import { speciesTitle } from "./ui/species-names";

const HOUR = 3_600_000;
const MAX_BIRDS = 6; // on the narrow branch
const MIN_GAP = 8.5; // in % of the wide branch: the width of a bird on the smallest one

/** The visits of one day as birds on a branch, by time on wide screens. Oldest first. */
export function Branch({ day, visits }: { day: string; visits: Visit[] }) {
  const { sunrise, sunset } = sunTimes(day);
  const midnight = Date.parse(startOfDay(day)!);
  const times = visits.map((visit) => Date.parse(visit.startedAt));
  const hour = (time: number) => (time - midnight) / HOUR;
  const start = Math.floor(hour(Math.min(times[0], sunrise.getTime())));
  // Half an hour is enough after the last bird or sunset.
  const end = Math.ceil(hour(Math.max(times.at(-1)!, sunset.getTime())) * 2) / 2;
  const left = (time: number) => ((hour(time) - start) / (end - start)) * 100;
  const hours = Array.from({ length: Math.floor(end - start) + 1 }, (_, i) => start + i);

  const groups: { left: number; visits: Visit[] }[] = [];
  visits.forEach((visit, i) => {
    const group = groups.at(-1);
    if (group && left(times[i]) - group.left < MIN_GAP) group.visits.push(visit);
    else groups.push({ left: left(times[i]), visits: [visit] });
  });
  const extra = visits.length - MAX_BIRDS;

  return (
    <section className="branch" aria-label="Bezoeken van deze dag op de tak">
      <div className="branch-wide">
        <div className="sun" style={{ left: `${left(sunrise.getTime())}%` }}>
          <span>Zon op {formatClock(sunrise)}</span>
        </div>
        <div className="sun set" style={{ left: `${left(sunset.getTime())}%` }}>
          <span>Zon onder {formatClock(sunset)}</span>
        </div>
        <div className="birds">
          {groups.map((group, i) => (
            <Bird key={group.visits[0].cover.id} visits={group.visits} flip={i % 2 === 1} left={group.left} />
          ))}
        </div>
        <div className="hours" aria-hidden="true">
          {hours.map((h) => (
            <span key={h} style={{ left: `${((h - start) / (end - start)) * 100}%` }}>
              {h}u
            </span>
          ))}
        </div>
      </div>
      <div className="branch-narrow">
        {visits.slice(0, MAX_BIRDS).map((visit, i) => (
          <Bird key={visit.cover.id} visits={[visit]} flip={i % 2 === 1} />
        ))}
        {extra > 0 && (
          <Link href={dayHref(day)} className="more" aria-label={`Nog ${extra} van deze dag`}>
            +{extra}
          </Link>
        )}
      </div>
    </section>
  );
}

const dayHref = (day: string) => `/?date=${day}#bezoeken`;

/** One visit, or a few that are too close together to show apart. */
function Bird({ visits, flip, left }: { visits: Visit[]; flip: boolean; left?: number }) {
  const [first] = visits;
  const isGroup = visits.length > 1;
  const time = formatClock(first.startedAt);
  const names = [...new Set(visits.map((visit) => speciesTitle(visit.cover.species)))].join(", ");
  return (
    <Link
      href={isGroup ? dayHref(dayOf(first.startedAt)) : `/clips/${first.firstClipId}`}
      className="bird"
      style={left === undefined ? undefined : { left: `${left}%` }}
      aria-label={isGroup ? `${visits.length} bezoeken vanaf ${time}: ${names}` : `${names}, ${time}`}
    >
      <span>{time}</span>
      <Image
        src={birdArt(first.cover.species[0]?.scientificName)}
        alt=""
        width={78}
        height={78}
        className={flip ? "flip" : undefined}
      />
      {isGroup && <b className="badge">{visits.length}</b>}
    </Link>
  );
}
