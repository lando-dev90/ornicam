import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { OtherNames } from "@/app/ui/species-names";
import { getSpecies } from "@/lib/data";
import { capitalize, formatMoment } from "@/lib/format";

export const metadata: Metadata = { title: "Soorten" };

export default function SpeciesPage() {
  return (
    <PageShell active="species">
      <h1>Soorten</h1>
      <Suspense fallback={<Waiting>De soorten worden opgehaald.</Waiting>}>
        <SpeciesTable />
      </Suspense>
    </PageShell>
  );
}

async function SpeciesTable() {
  const species = await getSpecies();
  if (!species.length) return <p>Nog geen soorten gezien.</p>;
  return (
    <section className="card padded">
      <table>
        <thead>
          <tr>
            <th scope="col">Soort</th>
            <th scope="col">Clips</th>
            <th scope="col">Laatst gezien</th>
          </tr>
        </thead>
        <tbody>
          {species.map((s) => (
            <tr key={s.id}>
              <th scope="row">
                <Link href={`/?species=${s.id}`}>{capitalize(s.name)}</Link>
                <OtherNames species={[s]} />
              </th>
              <td>{s.clipCount}</td>
              <td>{formatMoment(s.lastSeenAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
