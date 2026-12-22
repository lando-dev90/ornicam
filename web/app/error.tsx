"use client";

import Image from "next/image";
import { Message } from "./ui/message";
import { PageShell } from "./ui/page-shell";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <PageShell>
      <Message
        title="Er ging iets mis"
        picture={<Image src="/silhouettes/kuifmees.webp" alt="" width={180} height={180} />}
      >
        <p>De gegevens konden niet geladen worden.</p>
        <button className="button" onClick={() => retry()}>
          Opnieuw proberen
        </button>
      </Message>
    </PageShell>
  );
}
