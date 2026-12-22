import Image from "next/image";
import Link from "next/link";
import { birdArt } from "@/lib/bird-art";
import { Message, Nest } from "./ui/message";
import { PageShell } from "./ui/page-shell";

export default function NotFound() {
  return (
    <PageShell>
      <Message
        title="Niet gevonden"
        picture={
          <Nest>
            <Image
              src={birdArt("Troglodytes troglodytes")}
              alt=""
              width={140}
              height={140}
              className="nest-bird"
            />
          </Nest>
        }
      >
        <p>Deze pagina of clip bestaat niet.</p>
        <Link href="/" className="button">
          Naar alle bezoeken
        </Link>
      </Message>
    </PageShell>
  );
}
