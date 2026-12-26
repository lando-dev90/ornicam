import type { ClipSummary, SpeciesInfo } from "@/lib/data";
import { capitalize, formatList, formatPercent } from "@/lib/format";

/** "Koolmees en pimpelmees", for a title. */
export function speciesTitle(species: SpeciesInfo[]): string {
  return species.length ? capitalize(formatList(species.map((s) => s.name))) : "Onbekende vogel";
}

/** "91% en 78% zeker", or that a person named the bird. */
export function certainty({ species }: ClipSummary): string {
  if (!species.length) return "geen soort zeker genoeg";
  if (species.some((s) => s.conf === null)) return "met de hand benoemd";
  return `${formatList(species.map((s) => formatPercent(s.conf)))} zeker`;
}

/** English and scientific name, one line per species. */
export function OtherNames({ species }: { species: SpeciesInfo[] }) {
  return species.map((s) => (
    <span key={s.scientificName} className="other-names">
      {s.nameEn && (
        <>
          {s.nameEn}
          <span className="dot"> · </span>
        </>
      )}
      <em lang="la">{s.scientificName}</em>
    </span>
  ));
}

/** The other names, or what an unknown bird looks like. */
export function NamesOrGuess({ clip }: { clip: ClipSummary }) {
  if (clip.species.length) return <OtherNames species={clip.species} />;
  const [first, second] = clip.guesses;
  if (!first) return null;
  return (
    <span className="other-names">
      Lijkt op een {first.name}
      {second && ` of een ${second.name}`}
    </span>
  );
}
