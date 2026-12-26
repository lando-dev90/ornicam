import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BirdPicture } from "@/app/ui/bird-picture";
import { Eggs } from "@/app/ui/eggs";
import { Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { NamesOrGuess, speciesTitle } from "@/app/ui/species-names";
import {
  type Clip,
  getPreviousVisit,
  getSpecies,
  getVisitClips,
  type SpeciesStats,
  type Visit,
} from "@/lib/data";
import {
  capitalize,
  dayOf,
  daysAgo,
  formatClock,
  formatDay,
  formatMoment,
  formatPercent,
  formatRecentMoment,
  formatTime,
  plural,
} from "@/lib/format";
import { VisitPlayer } from "./visit-player";

export const metadata: Metadata = { title: "Bezoek" };

export default function VisitPage({ params }: PageProps<"/clips/[id]">) {
  return (
    <PageShell active="visits" back={{ href: "/", label: "Alle bezoeken" }}>
      <Suspense fallback={<Waiting>Het bezoek wordt opgehaald.</Waiting>}>
        <VisitContent params={params} />
      </Suspense>
    </PageShell>
  );
}

async function VisitContent({ params }: Pick<PageProps<"/clips/[id]">, "params">) {
  const { id } = await params;
  const clips = await getVisitClips(id);
  if (!clips.length) notFound();
  const [previous, allSpecies] = await Promise.all([
    getPreviousVisit(clips[0].recordedAt),
    getSpecies(),
  ]);
  const stats = new Map(allSpecies.map((s) => [s.scientificName, s]));

  return (
    <VisitPlayer
      key={id}
      start={clips.findIndex((clip) => clip.id === Number(id))}
      clips={clips.map((clip) => ({
        id: clip.id,
        videoUrl: clip.videoUrl,
        thumbUrl: clip.thumbUrl,
        time: formatTime(clip.recordedAt),
        clock: formatClock(clip.recordedAt),
        heading: <Heading clip={clip} clipCount={clips.length} />,
        guesses: <Guesses clip={clip} />,
        about: clip.species.map(({ scientificName }) => {
          const species = stats.get(scientificName);
          return species && <AboutSpecies key={species.id} species={species} />;
        }),
        detections: <Detections clip={clip} />,
      }))}
    >
      {previous && <PreviousVisit visit={previous} sameDayAs={clips[0].recordedAt} />}
    </VisitPlayer>
  );
}

function Heading({ clip, clipCount }: { clip: Clip; clipCount: number }) {
  return (
    <div className="visit-heading">
      <h1>{speciesTitle(clip.species)}</h1>
      <p>
        <NamesOrGuess clip={clip} />
      </p>
      <div className="visit-meta">
        <span>{formatMoment(clip.recordedAt)}</span>
        <span>{clip.camera}</span>
        <Eggs clips={clipCount} />
      </div>
      {!clip.species.length && (
        <Link href="/review" className="button light">
          Herken jij deze vogel?
        </Link>
      )}
    </div>
  );
}

function Guesses({ clip }: { clip: Clip }) {
  if (!clip.guesses.length) return null;
  return (
    <section className="card guesses">
      <h2>Beste gok van het model</h2>
      <ol>
        {clip.guesses.map((guess) => (
          <li key={guess.name}>
            <span>{capitalize(guess.name)}</span>
            <span className="bar" aria-hidden="true">
              <span style={{ width: `${guess.conf * 100}%` }} />
            </span>
            <span>{formatPercent(guess.conf)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function AboutSpecies({ species }: { species: SpeciesStats }) {
  const { id, name, visitCount, seen } = species;
  const firstDay = seen && dayOf(seen.firstAt);
  return (
    <Link href={`/species/${id}`} className="card about-species">
      <BirdPicture species={species} />
      <span>
        <strong>Alles over de {name}</strong>
        {firstDay && (
          <span>
            {plural(visitCount, "bezoek", "bezoeken")} sinds{" "}
            {daysAgo(firstDay) === 0 ? "vandaag" : formatDay(firstDay, false)}
          </span>
        )}
      </span>
    </Link>
  );
}

function Detections({ clip }: { clip: Clip }) {
  return (
    <details className="card detections" open>
      <summary>Detecties in deze clip</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Tijd</th>
            <th scope="col">Zeker een vogel</th>
            <th scope="col">Soort</th>
          </tr>
        </thead>
        <tbody>
          {clip.detections.map((d) => (
            <tr key={d.id}>
              <th scope="row">{d.time.toLocaleString("nl-BE")} s</th>
              <td>{formatPercent(d.birdConf)}</td>
              <td>
                {d.species
                  ? `${capitalize(d.species.name)} ${formatPercent(d.species.conf)}`
                  : "Onbekend"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function PreviousVisit({ visit, sameDayAs }: { visit: Visit; sameDayAs: string }) {
  const isSameDay = dayOf(visit.startedAt) === dayOf(sameDayAs);
  return (
    <Link href={`/clips/${visit.firstClipId}`} className="card previous">
      <span>Vorig bezoek</span>
      <strong>
        {speciesTitle(visit.cover.species)},{" "}
        {isSameDay ? formatClock(visit.startedAt) : formatRecentMoment(visit.startedAt)}
      </strong>
    </Link>
  );
}
