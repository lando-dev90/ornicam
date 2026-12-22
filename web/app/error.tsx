"use client";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <h1>Er ging iets mis</h1>
      <p>De gegevens konden niet geladen worden.</p>
      <button onClick={() => retry()}>Opnieuw proberen</button>
    </>
  );
}
