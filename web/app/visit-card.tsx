import Image from "next/image";
import Link from "next/link";
import type { Visit } from "@/lib/data";
import { formatClock } from "@/lib/format";
import { Eggs } from "./ui/eggs";
import { certainty, NamesOrGuess, speciesTitle } from "./ui/species-names";

type Props = {
  visit: Visit;
  label?: string; // makes it the big card
  showCamera: boolean;
};

export function VisitCard({ visit, label, showCamera }: Props) {
  const { cover, firstClipId, startedAt, clipCount, isNewSpecies } = visit;
  const time = formatClock(startedAt);
  return (
    <Link href={`/clips/${firstClipId}`} className={label ? "card visit big" : "card visit"}>
      <Image src={cover.thumbUrl} alt="" width={960} height={540} />
      {isNewSpecies && (
        <span className="stamp">
          Nieuwe <br />
          soort!
        </span>
      )}
      <div className="visit-text">
        {label && <span className="visit-label">{label}</span>}
        <strong className="card-title">{speciesTitle(cover.species)}</strong>
        <span className="visit-time">{time}</span>
        <div className="visit-names">
          <NamesOrGuess clip={cover} />
        </div>
        <span className="visit-certainty">
          {label && <span className="time-inline">{time}, </span>}
          {certainty(cover)}
          {isNewSpecies && !label && <span className="new-pill">nieuw!</span>}
        </span>
        {label && (
          <span className="button">
            <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true">
              <path d="M1 1 L13 8 L1 15 Z" fill="currentColor" />
            </svg>
            Bekijk bezoek
          </span>
        )}
      </div>
      <div className="visit-foot">
        {showCamera && <span>{cover.camera}</span>}
        <Eggs clips={clipCount} />
      </div>
    </Link>
  );
}
