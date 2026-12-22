import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SpeciesNames } from "@/app/species-names";
import { getClip } from "@/lib/data";
import { formatDateTime, formatPercent } from "@/lib/format";

export const metadata: Metadata = { title: "Clip" };

export default async function ClipPage({ params }: PageProps<"/clips/[id]">) {
  const clip = await getClip((await params).id);
  if (!clip) notFound();

  return (
    <>
      <p>
        <Link href="/">← Alle clips</Link>
      </p>
      <h1>
        <SpeciesNames species={clip.species} />
      </h1>
      <p>
        {formatDateTime(clip.recordedAt)} · {clip.camera}
      </p>
      <video src={clip.videoUrl} poster={clip.thumbUrl} controls playsInline preload="metadata" />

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
