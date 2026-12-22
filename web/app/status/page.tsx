import type { Metadata } from "next";
import { getStatus } from "@/lib/data";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Status" };

export default async function StatusPage() {
  const accounts = await getStatus();
  return (
    <>
      <h1>Status</h1>
      {accounts.map((a) => (
        <section key={a.id}>
          <h2>{a.name}</h2>
          <table>
            <tbody>
              <tr>
                <th>Blink-login</th>
                <td>{a.needsLogin ? "Opnieuw inloggen nodig" : "In orde"}</td>
              </tr>
              <tr>
                <th>Laatste run</th>
                <td>
                  {formatDateTime(a.lastRunAt)}
                  {a.lastRunAt && (a.lastRunOk ? " (gelukt)" : " (mislukt)")}
                </td>
              </tr>
              <tr>
                <th>Nieuwste clip</th>
                <td>{formatDateTime(a.newestClipAt)}</td>
              </tr>
              <tr>
                <th>Met vogel</th>
                <td>{a.counts.accepted}</td>
              </tr>
              <tr>
                <th>Zonder vogel</th>
                <td>{a.counts.rejected}</td>
              </tr>
              <tr>
                <th>In de wachtrij</th>
                <td>{a.counts.pending}</td>
              </tr>
              <tr>
                <th>Mislukt</th>
                <td>{a.counts.error}</td>
              </tr>
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
