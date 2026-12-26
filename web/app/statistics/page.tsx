import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Bars } from "@/app/ui/bars";
import { BirdImage } from "@/app/ui/bird-picture";
import { Message, Nest, Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { DAYS_SHOWN, getStatistics, WEEKS_SHOWN } from "@/lib/data";
import { addDays, capitalize, dayOf, daysAgo, formatDay, plural } from "@/lib/format";
import { busiestHours, hourBars } from "@/lib/hours";
import { sunTimes } from "@/lib/sun";
import { SunChart, SunTable, type SunDay } from "./sun-chart";

export const metadata: Metadata = { title: "Statistieken" };

type Data = NonNullable<Awaited<ReturnType<typeof getStatistics>>>;

export default function StatisticsPage() {
  return (
    <PageShell active="statistics">
      <Suspense fallback={<Waiting>De cijfers worden opgehaald.</Waiting>}>
        <Statistics />
      </Suspense>
    </PageShell>
  );
}

async function Statistics() {
  const data = await getStatistics();
  if (!data) {
    return (
      <Message title="Nog geen cijfers" picture={<Nest />}>
        <p>Zodra de eerste vogel langskomt, beginnen we te tellen.</p>
      </Message>
    );
  }
  const { firstDay, visitCount, clipCount, species } = data;
  const perDay = visitCount / (daysAgo(firstDay) + 1);
  const totals = [
    { label: visitCount === 1 ? "bezoek" : "bezoeken", value: visitCount },
    { label: clipCount === 1 ? "clip met een vogel" : "clips met een vogel", value: clipCount },
    { label: species.length === 1 ? "soort" : "soorten", value: species.length },
    {
      label: "bezoeken per dag",
      value: perDay.toLocaleString("nl-BE", { maximumFractionDigits: 1 }),
    },
  ];
  return (
    <>
      <div className="intro">
        <h1>Het voederhuisje in cijfers</h1>
        <p>
          {daysAgo(firstDay) === 0
            ? "De cijfers van vandaag, de eerste dag."
            : `Van ${formatDay(firstDay, false)} tot vandaag.`}
        </p>
      </div>
      <dl className="totals">
        {totals.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="charts">
        <Hours hours={data.hours} />
        <Weeks weeks={data.weeks} firstDay={firstDay} />
        <SunCharts days={data.days} firstDay={firstDay} />
      </div>
      <PerSpecies {...data} />
    </>
  );
}

function Chart({
  title,
  text,
  chart,
  table,
}: {
  title: string;
  text: string;
  chart: ReactNode;
  table: ReactNode;
}) {
  return (
    <section className="card padded">
      <h2>{title}</h2>
      <p>{text}</p>
      {chart}
      <details>
        <summary>Toon als tabel</summary>
        {table}
      </details>
    </section>
  );
}

function CountTable({ head, bars }: { head: string; bars: { label: string; value: number }[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">{head}</th>
          <th scope="col">Bezoeken</th>
        </tr>
      </thead>
      <tbody>
        {bars.map(({ label, value }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Hours({ hours }: Pick<Data, "hours">) {
  const bars = hourBars(hours);
  const busiest = busiestHours(hours);
  return (
    <Chart
      title="Drukste uren"
      text={
        busiest ? `De meeste vogels komen tussen ${busiest} uur.` : "Aantal bezoeken per uur."
      }
      chart={<Bars bars={bars} className="moss" />}
      table={<CountTable head="Uur" bars={bars} />}
    />
  );
}

/** The Monday of the week of this day. */
function mondayOf(day: string): string {
  return addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
}

function Weeks({ weeks, firstDay }: Pick<Data, "weeks" | "firstDay">) {
  const thisWeek = mondayOf(dayOf(new Date()));
  const all = daysAgo(mondayOf(firstDay)) - daysAgo(thisWeek);
  const count = Math.min(all / 7 + 1, WEEKS_SHOWN);
  const bars = Array.from({ length: count }, (_, i) => {
    const week = addDays(thisWeek, (i - count + 1) * 7);
    const [, month, date] = week.split("-").map(Number);
    return { label: `${date}/${month}`, value: weeks.get(week) ?? 0 };
  });
  return (
    <Chart
      title="Bezoeken per week"
      text={`${count === WEEKS_SHOWN ? `De laatste ${WEEKS_SHOWN} weken. ` : ""}Deze week is nog bezig.`}
      chart={<Bars bars={bars} className={count > 6 ? "moss weeks" : "moss"} />}
      table={<CountTable head="Week van" bars={bars} />}
    />
  );
}

function SunCharts({ days, firstDay }: Pick<Data, "days" | "firstDay">) {
  const today = dayOf(new Date());
  const count = Math.min(daysAgo(firstDay) + 1, DAYS_SHOWN);
  const shown = Array.from({ length: count }, (_, i) => addDays(today, i - count + 1));
  const toSunDay = (day: string, at: string | undefined, sun: Date): SunDay => ({
    day,
    isToday: day === today,
    bird: at
      ? { at, minutes: Math.round((sun.getTime() - Date.parse(at)) / 60_000) }
      : null,
  });
  // The camera started somewhere during the first day, so its first bird says nothing.
  const first = shown
    .filter((day) => day !== firstDay)
    .map((day) => toSunDay(day, days.get(day)?.firstAt, sunTimes(day).sunrise));
  // The last bird of today can still come.
  const last = shown
    .filter((day) => day !== today)
    .map((day) => toSunDay(day, days.get(day)?.lastAt, sunTimes(day).sunset));
  return (
    <>
      <SunSection title="De eerste vogel" sun="zonsopkomst" days={first} />
      <SunSection title="De laatste vogel" sun="zonsondergang" days={last} />
    </>
  );
}

function SunSection({ title, sun, days }: { title: string; sun: string; days: SunDay[] }) {
  if (!days.some((d) => d.bird)) {
    return (
      <section className="card padded">
        <h2>{title}</h2>
        <p>Nog te weinig dagen om te tonen.</p>
      </section>
    );
  }
  const isAfter = days.some((d) => d.bird && d.bird.minutes < 0);
  return (
    <Chart
      title={title}
      text={
        isAfter
          ? `Boven de lijn is voor ${sun}, eronder is erna.`
          : `Hoe hoger, hoe langer voor ${sun}.`
      }
      chart={<SunChart days={days} />}
      table={<SunTable days={days} sun={sun} />}
    />
  );
}

function PerSpecies({ species, unknownCount, visitCount }: Data) {
  const highest = Math.max(...species.map((s) => s.visitCount));
  const named = species.reduce((sum, s) => sum + s.visitCount, 0);
  const notes = [
    unknownCount === 1 && "1 bezoek bleef onbekend en staat hier niet bij.",
    unknownCount > 1 && `${unknownCount} bezoeken bleven onbekend en staan hier niet bij.`,
    named + unknownCount > visitCount && "Een bezoek met twee soorten telt voor allebei mee.",
  ].filter(Boolean);
  return (
    <section className="card padded per-species">
      <h2>Bezoeken per soort</h2>
      {notes.length > 0 && <p>{notes.join(" ")}</p>}
      <ul>
        {species.map((s) => (
          <li key={s.id}>
            <Link
              href={`/species/${s.id}`}
              aria-label={`${capitalize(s.name)}: ${plural(s.visitCount, "bezoek", "bezoeken")}`}
            >
              <BirdImage species={s} size={44} />
              {capitalize(s.name)}
              <span className="length" style={{ width: `${(s.visitCount / highest) * 100}%` }} />
              <b>{s.visitCount}</b>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
