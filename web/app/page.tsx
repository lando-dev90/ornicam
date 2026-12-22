import Image from "next/image";
import Link from "next/link";
import { getCameras, getSpecies, getVisits, UNKNOWN } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { OtherNames, SpeciesNames } from "./species-names";

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const text = (name: string) => {
    const value = params[name];
    return typeof value === "string" ? value : "";
  };
  const active = { species: text("species"), camera: text("camera"), date: text("date") };
  const page = /^[1-9]\d{0,5}$/.test(text("page")) ? Number(text("page")) : 1;
  const [{ visits, total, pages }, species, cameras] = await Promise.all([
    getVisits({ ...active, page }),
    getSpecies(),
    getCameras(),
  ]);
  const isFiltered = Object.values(active).some(Boolean);
  const pageHref = (target: number) => {
    const query = Object.entries(active).filter(([, value]) => value);
    return `/?${new URLSearchParams([...query, ["page", String(target)]])}`;
  };

  return (
    <>
      <h1>Bezoeken</h1>
      <form className="filters" key={JSON.stringify(active)}>
        <label>
          Soort
          <select name="species" defaultValue={active.species}>
            <option value="">Alle soorten</option>
            {species.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value={UNKNOWN}>Onbekend</option>
          </select>
        </label>
        <label>
          Camera
          <select name="camera" defaultValue={active.camera}>
            <option value="">Alle camera&apos;s</option>
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Datum
          <input type="date" name="date" defaultValue={active.date} />
        </label>
        <button>Filteren</button>
        {isFiltered && <Link href="/">Filters wissen</Link>}
      </form>

      {visits.length === 0 ? (
        <p>
          Geen bezoeken gevonden. {page > 1 && <Link href={pageHref(1)}>Naar de eerste pagina</Link>}
        </p>
      ) : (
        <>
          <p>{total === 1 ? "1 bezoek" : `${total} bezoeken`}</p>
          <ul className="clips">
            {visits.map(({ cover, firstClipId, startedAt, clipCount }) => (
              <li key={cover.id}>
                <Link href={`/clips/${firstClipId}`}>
                  <Image src={cover.thumbUrl} alt="" width={960} height={540} unoptimized />
                  <strong>
                    <SpeciesNames species={cover.species} />
                  </strong>
                  <OtherNames species={cover.species} />
                  <small>
                    {formatDateTime(startedAt)} · {cover.camera}
                    {clipCount > 1 && ` · ${clipCount} clips`}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {visits.length > 0 && pages > 1 && (
        <nav className="pages" aria-label="Pagina's">
          {page > 1 && <Link href={pageHref(page - 1)}>Nieuwer</Link>}
          <span>
            Pagina {page} van {pages}
          </span>
          {page < pages && <Link href={pageHref(page + 1)}>Ouder</Link>}
        </nav>
      )}
    </>
  );
}
