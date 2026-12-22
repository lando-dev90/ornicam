import type { SeenSpecies, SpeciesInfo } from "@/lib/data";
import { formatPercent } from "@/lib/format";

export function SpeciesNames({ species }: { species: SeenSpecies[] }) {
  if (!species.length) return "Onbekend";
  return species.map((s) => `${s.name} (${formatPercent(s.conf)})`).join(", ");
}

/** English and scientific name, one line per species. */
export function OtherNames({ species }: { species: SpeciesInfo[] }) {
  return species.map((s) => (
    <small key={s.scientificName} className="other-names">
      {s.nameEn && `${s.nameEn} · `}
      <em lang="la">{s.scientificName}</em>
    </small>
  ));
}
