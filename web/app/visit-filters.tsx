"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

type Option = { id: number | string; name: string };
type Values = { species: string; camera: string; date: string };

type Props = { active: Values; species: Option[]; cameras: Option[] };

/** Applies a choice at once. Without JavaScript it is a normal form with a button. */
export function VisitFilters({ active, species, cameras }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  // The fields must follow the URL, for example after going back or clearing the filters.
  useEffect(() => {
    for (const [name, value] of Object.entries(active)) {
      const field = form.current?.elements.namedItem(name);
      if (field instanceof HTMLSelectElement || field instanceof HTMLInputElement) {
        field.value = value;
      }
    }
  }, [active]);

  function apply() {
    if (!form.current) return;
    const values = [...new FormData(form.current)].filter(([, value]) => value);
    const query = new URLSearchParams(values as [string, string][]).toString();
    startTransition(() => router.push(query ? `/?${query}` : "/", { scroll: false }));
  }

  return (
    <form ref={form} className="filters" action="/" aria-busy={isPending}>
      <label>
        Soort
        <select name="species" defaultValue={active.species} onChange={apply}>
          <option value="">Alle soorten</option>
          {species.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {cameras.length > 1 && (
        <label>
          Camera
          <select name="camera" defaultValue={active.camera} onChange={apply}>
            <option value="">Alle camera&apos;s</option>
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Datum
        <input
          type="date"
          name="date"
          defaultValue={active.date}
          onChange={({ target }) => {
            // While typing, a date is incomplete or has a year such as 0002.
            const isTyping = target.validity.badInput || (target.value && target.value < "2000");
            if (!isTyping) apply();
          }}
        />
      </label>
      <noscript>
        <button className="button">Filteren</button>
      </noscript>
      {Object.values(active).some(Boolean) && (
        <Link href="/" scroll={false} className="clear">
          Filters wissen
        </Link>
      )}
    </form>
  );
}
