import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OtherNames, SpeciesNames } from "@/app/species-names";
import { type Clip, getVisitClips } from "@/lib/data";
import { formatDateTime, formatPercent, formatTime } from "@/lib/format";
import { VisitPlayer } from "./visit-player";

export const metadata: Metadata = { title: "Bezoek" };

export default async function VisitPage({ params }: PageProps<"/clips/[id]">) {
  const { id } = await params;
  const clips = await getVisitClips(id);
  if (!clips.length) notFound();

  return (
    <>
      <p>
        <Link href="/">← Alle bezoeken</Link>
      </p>
      <VisitPlayer
        key={id}
        start={clips.findIndex((clip) => clip.id === Number(id))}
        clips={clips.map((clip) => ({
          id: clip.id,
          videoUrl: clip.videoUrl,
          thumbUrl: clip.thumbUrl,
          time: formatTime(clip.recordedAt),
          heading: <Heading clip={clip} />,
          details: <Details clip={clip} />,
        }))}
      />
    </>
  );
}

function Heading({ clip }: { clip: Clip }) {
  return (
    <>
      <h1>
        <SpeciesNames species={clip.species} />
      </h1>
      <OtherNames species={clip.species} />
      <p>
        {formatDateTime(clip.recordedAt)} · {clip.camera}
      </p>
    </>
  );
}

function Details({ clip }: { clip: Clip }) {
  return (
    <>
      <h2>Beste gok van het model</h2>
      <ol>
        {clip.top3.map((s) => (
          <li key={s.name}>
            {s.name}: {formatPercent(s.conf)}
          </li>
        ))}
      </ol>

      <details>
        <summary>Detecties ({clip.detections.length})</summary>
        <table>
          <thead>
            <tr>
              <th>Tijd</th>
              <th>Zeker een vogel</th>
              <th>Soort</th>
            </tr>
          </thead>
          <tbody>
            {clip.detections.map((d) => (
              <tr key={d.id}>
                <td>{d.time.toLocaleString("nl-BE")} s</td>
                <td>{formatPercent(d.birdConf)}</td>
                <td>
                  <SpeciesNames species={d.species ? [d.species] : []} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
