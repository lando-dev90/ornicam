import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BirdPicture } from "@/app/ui/bird-picture";
import { Eggs } from "@/app/ui/eggs";
import { Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { OtherNames } from "@/app/ui/species-names";
import { getSpeciesPage, type Visit } from "@/lib/data";
import {
  capitalize,
  dayOf,
  daysAgo,
  formatClock,
  formatMoment,
  formatPercent,
  formatShortDay,
  plural,
} from "@/lib/format";

export const metadata: Metadata = { title: "Soort" };

type Data = NonNullable<Awaited<ReturnType<typeof getSpeciesPage>>>;

export default function SpeciesDetailPage({ params }: PageProps<"/species/[id]">) {
  return (
    <PageShell active="species" tall back={{ href: "/species", label: "Het vogelalbum" }}>
      <Suspense fallback={<Waiting>De soort wordt opgehaald.</Waiting>}>
        <SpeciesContent params={params} />
      </Suspense>
    </PageShell>
  );
}

async function SpeciesContent({ params }: Pick<PageProps<"/species/[id]">, "params">) {
  const { id } = await params;
  const data = await getSpeciesPage(id);
  if (!data) notFound();
  const { species, hours, photos, visits } = data;
  const more = species.visitCount - visits.length;

  return (
    <>
      <div className="species-top">
        <div className="visit-heading">
          <h1>{capitalize(species.name)}</h1>
          <p>
            <OtherNames species={[species]} />
          </p>
        </div>
        <BirdPicture species={species} />
        <Facts {...data} />
      </div>
      {photos.length > 0 && <Photos photos={photos} name={species.name} />}
      {hours.length > 0 && <Hours hours={hours} />}
      {visits.length > 0 && (
        <section className="block species-visits">
          <h2>Alle bezoeken</h2>
          <ul>
            {visits.map((visit) => (
              <VisitRow key={visit.cover.id} visit={visit} speciesName={species.name} />
            ))}
          </ul>
          {more > 0 && (
            <Link href={`/?species=${species.id}#bezoeken`} className="button light">
              Nog {plural(more, "bezoek", "bezoeken")} tonen
            </Link>
          )}
        </section>
      )}
    </>
  );
}

function Facts({ species, clipsToday }: Data) {
  if (!species.seen) {
    return (
      <section className="card padded facts">
        <h2>Nog niet gezien</h2>
        <p>Zodra deze vogel langskomt, vind je hier de foto&apos;s en bezoeken.</p>
      </section>
    );
  }
  const { firstAt, lastAt } = species.seen;
  const perDay = species.visitCount / (daysAgo(dayOf(firstAt)) + 1);
  const facts = [
    { label: "Eerste keer", value: shortDay(firstAt), note: formatClock(firstAt) },
    { label: "Laatste keer", value: shortDay(lastAt), note: formatClock(lastAt) },
    {
      label: "Bezoeken",
      value: species.visitCount,
      note:
        perDay < 0.1
          ? "minder dan 1 per week"
          : `${perDay.toLocaleString("nl-BE", { maximumFractionDigits: 1 })} per dag`,
    },
    { label: "Clips", value: species.clipCount, note: `${clipsToday} vandaag` },
  ];
  return (
    <dl className="card padded facts">
      {facts.map(({ label, value, note }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
          <dd>{note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Vandaag", "Gisteren" or "21 dec" */
function shortDay(iso: string): string {
  const day = dayOf(iso);
  return ["Vandaag", "Gisteren"][daysAgo(day)] ?? formatShortDay(day);
}

function Photos({ photos, name }: { photos: Data["photos"]; name: string }) {
  return (
    <section className="block species-photos">
      <h2>Mooiste foto&apos;s</h2>
      <div className="photos">
        {photos.map((photo) => (
          <Link key={photo.clipId} href={`/clips/${photo.clipId}`}>
            <Image src={photo.url} alt={`Foto van de ${name}`} width={300} height={300} />
            {formatShortDay(dayOf(photo.recordedAt))}, {formatPercent(photo.conf)}
          </Link>
        ))}
      </div>
    </section>
  );
}

const ENOUGH_VISITS = 10; // before that, the busiest hours mean little

function Hours({ hours }: { hours: Data["hours"] }) {
  const counts = new Map(hours.map((h) => [h.hour, h.visits]));
  const count = (hour: number) => counts.get(hour) ?? 0;
  const start = Math.min(7, hours[0].hour);
  const end = Math.max(17, hours.at(-1)!.hour);
  const shown = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const highest = Math.max(...hours.map((h) => h.visits));
  const total = hours.reduce((sum, h) => sum + h.visits, 0);
  const twoHours = (hour: number) => count(hour) + count(hour + 1);
  const busiest = shown.slice(0, -1).reduce((a, b) => (twoHours(b) > twoHours(a) ? b : a));
  return (
    <section className="card padded species-hours">
      <h2>Vaste uren</h2>
      <p>
        {total >= ENOUGH_VISITS && `Vooral tussen ${busiest} en ${busiest + 2} uur. `}
        Aantal bezoeken per uur.
      </p>
      <ol className="hour-bars">
        {shown.map((hour) => (
          <li key={hour}>
            <span className="hour">{hour}u</span>
            <span className="column">
              {count(hour) > 0 && (
                <>
                  {count(hour)}
                  <span style={{ height: `${(count(hour) / highest) * 85}%` }} />
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function VisitRow({ visit, speciesName }: { visit: Visit; speciesName: string }) {
  const { cover, firstClipId, startedAt, clipCount } = visit;
  const conf = cover.species.find((s) => s.name === speciesName)?.conf;
  return (
    <li>
      <Link href={`/clips/${firstClipId}`} className="card visit-row">
        <Image src={cover.thumbUrl} alt="" width={960} height={540} />
        <span className="visit-row-text">
          <strong className="card-title">{formatMoment(startedAt)}</strong>
          {conf !== undefined && <span>{formatPercent(conf)} zeker</span>}
        </span>
        <Eggs clips={clipCount} />
      </Link>
    </li>
  );
}
