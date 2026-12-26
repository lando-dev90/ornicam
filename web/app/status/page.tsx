import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { getReviewCount, getStatus } from "@/lib/data";
import { formatClock, formatMoment, formatRecentDay, dayOf, plural } from "@/lib/format";
import { SyncButton } from "./sync-button";

export const metadata: Metadata = { title: "Status" };

type Account = Awaited<ReturnType<typeof getStatus>>[number];

export default function StatusPage() {
  return (
    <PageShell active="shed">
      <Suspense fallback={<Waiting>De status wordt opgehaald.</Waiting>}>
        <Status />
      </Suspense>
    </PageShell>
  );
}

function title(accounts: Account[]): string {
  if (!accounts.length) return "Nog geen camera ingesteld";
  if (accounts.some((a) => a.needsLogin)) return "Blink vraagt een nieuwe login";
  if (accounts.some((a) => !a.lastRunAt)) return "Nog niet alles is opgestart";
  if (accounts.some((a) => !a.lastRunOk)) return "De laatste run is mislukt";
  return "Alles vliegt";
}

async function Status() {
  const [accounts, reviewCount] = await Promise.all([getStatus(), getReviewCount()]);
  const lastRun = accounts.map((a) => a.lastRunAt ?? "").toSorted().at(-1);
  return (
    <>
      <div className="intro">
        <h1>{title(accounts)}</h1>
        <p>
          Tussen 4 en 21 uur halen we elk uur nieuwe clips op.
          {lastRun &&
            ` De laatste keer was ${formatRecentDay(dayOf(lastRun))} om ${formatClock(lastRun)}.`}
        </p>
        <SyncButton />
      </div>
      <div className="accounts">
        {accounts.map((a) => (
          <section key={a.id} className="card padded">
            <h2>
              <Image src={`/icons/garden-${a.icon}.svg`} alt="" width={36} height={36} />
              {a.name}
            </h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Wat</th>
                  <th scope="col">Stand</th>
                </tr>
              </thead>
              <tbody>
                <Row label="Blink-login" ok={!a.needsLogin}>
                  {a.needsLogin ? "Opnieuw inloggen nodig" : "In orde"}
                </Row>
                <Row label="Laatste run" ok={a.lastRunAt ? a.lastRunOk : undefined}>
                  {formatMoment(a.lastRunAt)}
                  {a.lastRunAt && !a.lastRunOk && " (mislukt)"}
                </Row>
                <Row label="Nieuwste clip">{formatMoment(a.newestClipAt)}</Row>
                <Row label="Met vogel">{a.counts.accepted}</Row>
                <Row label="Zonder vogel">{a.counts.rejected}</Row>
                <Row label="In de wachtrij">{a.counts.pending}</Row>
                <Row label="Mislukt">{a.counts.error}</Row>
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <section className="card padded review-link">
        <div>
          <h2>Nakijken</h2>
          <p>
            {reviewCount
              ? `${plural(reviewCount, "clip", "clips")} zonder soort. Herken jij de vogel?`
              : "Alle vogels hebben een naam."}
          </p>
        </div>
        <Link href="/review" className="button light">
          Naar nakijken
        </Link>
      </section>
    </>
  );
}

function Row({ label, ok, children }: { label: string; ok?: boolean; children: React.ReactNode }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>
        {ok !== undefined && (
          <svg className={ok ? "mark" : "mark bad"} viewBox="0 0 20 20" aria-hidden="true">
            <path d={ok ? "M3 11 L8 16 L17 4" : "M4 4 L16 16 M16 4 L4 16"} />
          </svg>
        )}
        {children}
      </td>
    </tr>
  );
}
