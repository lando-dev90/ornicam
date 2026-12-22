import type { Metadata } from "next";
import Link from "next/link";
import { OtherNames } from "@/app/species-names";
import { getSpecies } from "@/lib/data";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Soorten" };

export default async function SpeciesPage() {
  const species = await getSpecies();
  return (
    <>
      <h1>Soorten</h1>
      {species.length === 0 ? (
        <p>Nog geen soorten gezien.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Soort</th>
              <th>Clips</th>
              <th>Laatst gezien</th>
            </tr>
          </thead>
          <tbody>
            {species.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/?species=${s.id}`}>{s.name}</Link>
                  <OtherNames species={[s]} />
                </td>
                <td>{s.clipCount}</td>
                <td>{formatDateTime(s.lastSeenAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
