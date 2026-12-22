import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1>Niet gevonden</h1>
      <p>
        Deze pagina of clip bestaat niet. <Link href="/">Naar alle bezoeken</Link>
      </p>
    </>
  );
}
