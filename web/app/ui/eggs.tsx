import Image from "next/image";
import { plural } from "@/lib/format";

const MAX_EGGS = 6;

export function Egg({ index }: { index: number }) {
  return <Image src={`/icons/egg-${(index % 5) + 1}.svg`} alt="" width={20} height={26} />;
}

/** One egg per clip, up to six, and the number. */
export function Eggs({ clips }: { clips: number }) {
  return (
    <span className="eggs">
      {Array.from({ length: Math.min(clips, MAX_EGGS) }, (_, i) => (
        <Egg key={i} index={i} />
      ))}
      <span>{plural(clips, "clip", "clips")}</span>
    </span>
  );
}
