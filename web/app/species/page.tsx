import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BirdImage, BirdPicture } from "@/app/ui/bird-picture";
import { Egg } from "@/app/ui/eggs";
import { Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { getSpecies, type SpeciesStats } from "@/lib/data";
import {
  capitalize,
  dayOf,
  daysAgo,
  formatClock,
  formatDay,
  formatList,
  formatShortDay,
  plural,
} from "@/lib/format";
import { SortSelect } from "./sort-select";

export const metadata: Metadata = { title: "Soorten" };

const SORTS = { "": "Meest gezien", latest: "Laatst gezien", name: "Naam" };

export default function SpeciesPage({ searchParams }: PageProps<"/species">) {
  return (
    <PageShell active="species">
      <Suspense fallback={<Waiting>De soorten worden opgehaald.</Waiting>}>
        <Album searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

type Seen = SpeciesStats & { seen: NonNullable<SpeciesStats["seen"]> };

const isNewToday = (s: Seen) => daysAgo(dayOf(s.seen.firstAt)) === 0;

async function Album({ searchParams }: Pick<PageProps<"/species">, "searchParams">) {
  const params = await searchParams;
  const show = params.show === "seen" || params.show === "todo" ? params.show : "";
  const sort = params.sort === "latest" || params.sort === "name" ? params.sort : "";

  const all = await getSpecies(); // most visits first
  const seen = all.filter((s): s is Seen => s.seen !== null);
  const todo = all.filter((s) => !s.seen);
  if (sort === "latest") {
    seen.sort((a, b) => Date.parse(b.seen.lastAt) - Date.parse(a.seen.lastAt));
  }
  if (sort === "name") seen.sort((a, b) => a.name.localeCompare(b.name, "nl"));
  // New species always come first.
  seen.sort((a, b) => Number(isNewToday(b)) - Number(isNewToday(a)));

  const tabs = [
    { value: "", label: "Alles", count: all.length },
    { value: "seen", label: "Gezien", count: seen.length },
    { value: "todo", label: "Nog niet", count: todo.length },
  ];

  return (
    <>
      <div className="intro">
        <h1>Het vogelalbum</h1>
        <p>{describe(seen, all.length)}</p>
      </div>
      <div
        className="album-eggs"
        role="img"
        aria-label={`${seen.length} van de ${all.length} eitjes gevuld`}
      >
        {all.map((s, i) => (i < seen.length ? <Egg key={s.id} index={i} /> : <EmptyEgg key={s.id} />))}
      </div>
      <div className="album-filters">
        <nav className="tabs" aria-label="Tonen">
          {tabs.map(({ value, label, count }) => {
            const query = new URLSearchParams({
              ...(value && { show: value }),
              ...(sort && { sort }),
            });
            return (
              <Link
                key={value}
                href={query.size ? `/species?${query}` : "/species"}
                scroll={false}
                aria-current={value === show ? "true" : undefined}
              >
                {label} ({count})
              </Link>
            );
          })}
        </nav>
        {show !== "todo" && <SortSelect show={show} sort={sort} options={SORTS} />}
      </div>

      {show !== "todo" && (
        <section className="block">
          <h2>Al gezien</h2>
          {seen.length ? (
            <div className="album">
              {seen.map((s) => (
                <SpeciesCard key={s.id} species={s} />
              ))}
            </div>
          ) : (
            <p>Er kwam nog geen vogel langs die we herkenden.</p>
          )}
        </section>
      )}
      {show !== "seen" && todo.length > 0 && (
        <section className="block">
          <h2>Nog te ontdekken</h2>
          <div className="album-todo">
            {todo.map((s) => (
              <Link key={s.id} href={`/species/${s.id}`}>
                <BirdImage species={s} size={96} />
                {capitalize(s.name)}
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** "3 van de 41 soorten gezien sinds 21 december. De vink is er vandaag bij gekomen." */
function describe(seen: Seen[], total: number): string {
  if (!seen.length) return `Nog geen van de ${total} soorten gezien.`;
  const first = seen.map((s) => dayOf(s.seen.firstAt)).sort()[0];
  const since = daysAgo(first) === 0 ? "vandaag" : formatDay(first, false);
  const count = `${seen.length} van de ${total} soorten gezien sinds ${since}.`;
  const added = seen.filter(isNewToday);
  if (!added.length || added.length === seen.length) return count;
  const names = capitalize(formatList(added.map((s) => `de ${s.name}`)));
  return `${count} ${names} ${added.length === 1 ? "is" : "zijn"} er vandaag bij gekomen.`;
}

function SpeciesCard({ species }: { species: Seen }) {
  const { id, name, nameEn, scientificName, visitCount, clipCount, seen } = species;
  const isNew = isNewToday(species);
  const day = dayOf(seen.lastAt);
  const lastDay = ["vandaag", "gisteren"][daysAgo(day)] ?? formatShortDay(day);
  return (
    <Link href={`/species/${id}`} className={isNew ? "card species-card new" : "card species-card"}>
      <BirdPicture species={species} />
      {isNew && (
        <span className="stamp">
          Nieuw <br />
          vandaag
        </span>
      )}
      <div className="species-names">
        <strong className="card-title">{capitalize(name)}</strong>
        <span className="other-names">
          {nameEn}
          <em lang="la">{scientificName}</em>
        </span>
      </div>
      <div className="species-foot">
        <b>{plural(visitCount, "bezoek", "bezoeken")}</b>
        <span className="comma">, </span>
        <span className="clips">{plural(clipCount, "clip", "clips")}</span>
        <span className="last">
          {lastDay} {formatClock(seen.lastAt)}
          {isNew && <span className="new-pill">nieuw!</span>}
        </span>
      </div>
    </Link>
  );
}

function EmptyEgg() {
  return (
    <svg viewBox="0 0 20 26">
      <path d="M10 1 C15 1 19 10 19 16 C19 22 15 25 10 25 C5 25 1 22 1 16 C1 10 5 1 10 1 Z" />
    </svg>
  );
}
