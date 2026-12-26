import type { Metadata } from "next";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Waiting } from "@/app/ui/message";
import { PageShell } from "@/app/ui/page-shell";
import { birdArt } from "@/lib/bird-art";
import { getReview } from "@/lib/data";
import { capitalize, formatMoment, formatPercent, plural } from "@/lib/format";
import { CODE_COOKIE } from "./code-cookie";
import { CodeForm, CorrectionForm } from "./forms";

export const metadata: Metadata = { title: "Nakijken" };

type Data = Awaited<ReturnType<typeof getReview>>;

export default function ReviewPage() {
  return (
    <PageShell active="shed" back={{ href: "/status", label: "Schuurtje" }}>
      <Suspense fallback={<Waiting>De clips worden opgehaald.</Waiting>}>
        <Review />
      </Suspense>
    </PageShell>
  );
}

async function Review() {
  const [{ total, clips, corrected, species }, store] = await Promise.all([getReview(), cookies()]);
  const hasCode = store.has(CODE_COOKIE);
  return (
    <>
      <div className="intro">
        <h1>{total ? "Welke vogel is dit?" : "Alles is nagekeken"}</h1>
        <p>
          {total
            ? `Het model herkende deze vogels niet. Kies de vogel die jij ziet. Nog ${plural(total, "clip", "clips")} te gaan.`
            : "Alle vogels hebben een naam."}
        </p>
      </div>
      <div className="review-layout">
        <div className="review-list">
          {clips.map((clip) => (
            <ClipCard key={clip.id} clip={clip} species={species} hasCode={hasCode} />
          ))}
        </div>
        <div className="review-side">
          <section className="card padded">
            <h2>Tuincode</h2>
            {hasCode ? (
              <p>De code is bewaard op dit toestel.</p>
            ) : (
              <>
                <p>
                  Alleen wie de tuincode kent, kan een soort kiezen. Je vult hem één keer in op dit
                  toestel.
                </p>
                <CodeForm />
              </>
            )}
          </section>
          {corrected.length > 0 && <Corrected clips={corrected} hasCode={hasCode} />}
        </div>
      </div>
    </>
  );
}

function ClipCard({
  clip,
  species,
  hasCode,
}: {
  clip: Data["clips"][number];
  species: Data["species"];
  hasCode: boolean;
}) {
  const selectId = `other-${clip.id}`;
  return (
    <section className="card review-clip">
      <video src={clip.videoUrl} poster={clip.thumbUrl} controls muted playsInline preload="none" />
      <div>
        <h2>{formatMoment(clip.recordedAt)}</h2>
        <CorrectionForm clipId={clip.id} hasCode={hasCode}>
          {clip.guesses.slice(0, 2).map((guess) => (
            <button
              key={guess.species.id}
              className="choice"
              name="species"
              value={guess.species.id}
            >
              <Image src={birdArt(guess.species.scientificName)} alt="" width={48} height={48} />
              <span>
                <strong>{capitalize(guess.species.name)}</strong>
                {formatPercent(guess.conf)} zeker
              </span>
            </button>
          ))}
          <label htmlFor={selectId}>Andere soort</label>
          <select id={selectId} name="other" className="review-field" defaultValue="">
            <option value="">Kies uit de lijst</option>
            {species.map((s) => (
              <option key={s.id} value={s.id}>
                {capitalize(s.name)}
              </option>
            ))}
          </select>
          <button className="button">Bewaren</button>
        </CorrectionForm>
      </div>
    </section>
  );
}

function Corrected({ clips, hasCode }: { clips: Data["corrected"]; hasCode: boolean }) {
  return (
    <section className="card padded">
      <h2>Laatst verbeterd</h2>
      <ul className="corrected">
        {clips.map((clip) => (
          <li key={clip.id}>
            <Link href={`/clips/${clip.id}`}>
              <strong>Onbekend werd {clip.name}</strong>
            </Link>
            <br />
            {formatMoment(clip.recordedAt)}
            {hasCode && (
              <CorrectionForm clipId={clip.id} hasCode>
                <button className="link-button" name="undo" value="1">
                  Ongedaan maken
                </button>
              </CorrectionForm>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
