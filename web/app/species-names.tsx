import type { SeenSpecies } from "@/lib/data";
import { formatPercent } from "@/lib/format";

export function SpeciesNames({ species }: { species: SeenSpecies[] }) {
  if (!species.length) return "Onbekend";
  return species.map((s) => `${s.name} (${formatPercent(s.conf)})`).join(", ");
}
