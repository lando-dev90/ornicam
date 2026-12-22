import Image from "next/image";
import { birdArt } from "@/lib/bird-art";
import type { SpeciesStats } from "@/lib/data";

const WASHES = ["oker", "groen", "blauw"];

/** The drawing of a species, as a grey shape as long as it was not seen. */
export function BirdImage({ species, size }: { species: SpeciesStats; size: number }) {
  const src = birdArt(species.scientificName);
  const isGrey = !species.seen && src.startsWith("/birds/");
  return (
    <Image src={src} alt="" width={size} height={size} className={isGrey ? "grey" : undefined} />
  );
}

/** The drawing of a species on a wash of colour, always the same one. */
export function BirdPicture({ species }: { species: SpeciesStats }) {
  return (
    <span className={`bird-picture ${WASHES[species.id % WASHES.length]}`}>
      <BirdImage species={species} size={420} />
    </span>
  );
}
