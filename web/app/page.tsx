import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import {
  getCameras,
  getLastDay,
  getSpecies,
  getStatus,
  getVisits,
  PAGE_SIZE,
  UNKNOWN,
} from "@/lib/data";
import { describeDay, TODAY_TITLE } from "@/lib/day-summary";
import { capitalize, daysAgo, formatDay, formatRecentMoment, isRecent, plural } from "@/lib/format";
import { Branch } from "./branch";
import { Message, Nest, Waiting } from "./ui/message";
import { PageShell } from "./ui/page-shell";
import { VisitCard } from "./visit-card";
import { VisitFilters } from "./visit-filters";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <PageShell active="visits" tall>
      <Suspense fallback={<Waiting>De bezoeken worden opgehaald.</Waiting>}>
        <Visits searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Visits({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const params = await searchParams;
  const text = (name: string) => {
    const value = params[name];
    return typeof value === "string" ? value : "";
  };
  const active = { species: text("species"), camera: text("camera"), date: text("date") };
  const page = /^[1-9]\d{0,5}$/.test(text("page")) ? Number(text("page")) : 1;
  const [{ days, total, pages }, lastDay, species, cameras, accounts] = await Promise.all([
    getVisits({ ...active, page }),
    page === 1 ? getLastDay() : null,
    getSpecies(),
    getCameras(),
    getStatus(),
  ]);
  const isFiltered = Object.values(active).some(Boolean);
  const pageHref = (target: number) => {
    const query = Object.entries(active).filter(([, value]) => value);
    if (target > 1) query.push(["page", String(target)]);
    return query.length ? `/?${new URLSearchParams(query)}` : "/";
  };
  const shown = days.reduce((sum, day) => sum + day.visits.length, 0);
  const before = (page - 1) * PAGE_SIZE;

  return (
    <>
      <Intro page={page} lastDay={lastDay} />
      <LoginBanner accounts={accounts} />
      <VisitFilters
        active={active}
        cameras={cameras}
        species={[
          ...species.filter((s) => s.seen).map((s) => ({ id: s.id, name: capitalize(s.name) })),
          { id: UNKNOWN, name: "Onbekend" },
        ]}
      />

      <div className="days" id="bezoeken">
        {page > 1 && shown > 0 && (
          <Link href={pageHref(page - 1)} className="button light newer">
            Nieuwere bezoeken tonen
          </Link>
        )}
        {days.map(({ day, visits, total }, dayIndex) => (
          <section key={day}>
            <div className="day-head">
              <h2>
                {daysAgo(day) === 1 ? (
                  <>
                    Gisteren<span className="wide-only">, {formatDay(day)}</span>
                  </>
                ) : (
                  capitalize(formatDay(day))
                )}
              </h2>
              <span>{plural(total, "bezoek", "bezoeken")}</span>
            </div>
            <div className="visits">
              {visits.map((visit, i) => (
                <VisitCard
                  key={visit.cover.id}
                  visit={visit}
                  showCamera={cameras.length > 1}
                  label={
                    page === 1 && dayIndex === 0 && i === 0
                      ? isFiltered
                        ? "Laatste in deze lijst"
                        : isRecent(visit.startedAt)
                          ? "Net binnen"
                          : "Laatste bezoek"
                      : undefined
                  }
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {shown === 0 ? (
        <Message title="Geen bezoeken gevonden" picture={<Nest />}>
          {page > 1 ? (
            <>
              <p>Zo ver gaat de lijst niet terug.</p>
              <Link href={pageHref(1)} className="button">
                Naar de nieuwste bezoeken
              </Link>
            </>
          ) : isFiltered ? (
            <>
              <p>
                {active.date
                  ? "Op deze dag kwam er geen vogel langs. Kies een andere dag of soort."
                  : "Bij deze keuze horen nog geen bezoeken."}
              </p>
              <Link href="/" className="button">
                Filters wissen
              </Link>
            </>
          ) : (
            <p>Er kwam nog geen vogel langs.</p>
          )}
        </Message>
      ) : (
        <div className="older">
          {page < pages && (
            <Link href={pageHref(page + 1)} className="button light">
              Oudere bezoeken tonen
            </Link>
          )}
          <span>
            {page > 1 ? `Bezoek ${before + 1} tot ${before + shown}` : shown} van{" "}
            {plural(total, "bezoek", "bezoeken")}
            {page === 1 && " getoond"}
          </span>
        </div>
      )}
    </>
  );
}

function Intro({
  page,
  lastDay,
}: {
  page: number;
  lastDay: Awaited<ReturnType<typeof getLastDay>>;
}) {
  if (page > 1) return <h1>Oudere bezoeken</h1>;
  if (!lastDay?.visits.length) return <h1>{TODAY_TITLE}</h1>;
  const { title, intro } = describeDay(lastDay.day, lastDay.visits);
  return (
    <>
      <div className="intro">
        <h1>{title}</h1>
        <p>{intro}</p>
      </div>
      <Branch {...lastDay} />
    </>
  );
}

/** Warns when Blink wants a new login, because then no new clips come in. */
function LoginBanner({ accounts }: { accounts: Awaited<ReturnType<typeof getStatus>> }) {
  return accounts
    .filter((account) => account.needsLogin)
    .map((account) => (
      <section key={account.id} className="card banner">
        <Image src={`/icons/garden-${account.icon}.svg`} alt="" width={44} height={44} />
        <div>
          <h2>{account.name} ligt stil</h2>
          <p>
            Blink vraagt om opnieuw in te loggen.
            {account.newestClipAt &&
              ` De laatste clip is van ${formatRecentMoment(account.newestClipAt)}.`}
          </p>
        </div>
        <Link href="/status" className="button light">
          Naar de status
        </Link>
      </section>
    ));
}
