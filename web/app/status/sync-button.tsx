"use client";

import { useActionState } from "react";
import { startSync, type SyncResult } from "./actions";

const MESSAGES: Record<SyncResult, string> = {
  started: "Aangevraagd. Over enkele minuten zijn de nieuwe clips er. Herlaad dan deze pagina.",
  "too-soon": "Er is net al een ronde aangevraagd. Probeer het over 10 minuten opnieuw.",
  failed: "Het starten is mislukt. Probeer het later opnieuw.",
};

export function SyncButton() {
  const [result, action, isPending] = useActionState<SyncResult | null>(startSync, null);
  return (
    <form className="sync" action={action}>
      <button className="button" disabled={isPending}>
        {isPending ? "Bezig…" : "Nu clips ophalen"}
      </button>
      <span role="status">{!isPending && result && MESSAGES[result]}</span>
    </form>
  );
}
