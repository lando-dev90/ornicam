import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OtherNames, SpeciesNames } from "@/app/species-names";
import { getClip } from "@/lib/data";
import { formatDateTime, formatPercent, formatTime } from "@/lib/format";

export const metadata: Metadata = { title: "Clip" };

export default async function ClipPage({ params }: PageProps<"/clips/[id]">) {
  const clip = await getClip((await params).id);
  if (!clip) notFound();

  return (
    <>
      <p>
        <Link href="/">← Alle bezoeken</Link>
      </p>
      <h1>
        <SpeciesNames species={clip.species} />
      </h1>
      <OtherNames species={clip.species} />
      <p>
        {formatDateTime(clip.recordedAt)} · {clip.camera}
      </p>
      <video src={clip.videoUrl} poster={clip.thumbUrl} controls playsInline preload="metadata" />

      {clip.visitClips.length > 1 && (
        <>
          <h2>Dit bezoek ({clip.visitClips.length} clips)</h2>
          <ul className="clips small">
            {clip.visitClips.map((c) => (
              <li key={c.id}>
                <Link href={`/clips/${c.id}`} aria-current={c.id === clip.id ? "page" : undefined}>
                  <Image src={c.thumbUrl} alt="" width={960} height={540} unoptimized />
                  <small>{formatTime(c.recordedAt)}</small>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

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
