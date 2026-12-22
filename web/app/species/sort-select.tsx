"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

type Props = { show: string; sort: string; options: Record<string, string> };

/** Applies a choice at once. Without JavaScript it is a normal form with a button. */
export function SortSelect({ show, sort, options }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <form className="filters" action="/species" aria-busy={isPending}>
      {show && <input type="hidden" name="show" value={show} />}
      <label>
        Volgorde
        <select
          key={sort} // follow the URL, for example after going back
          name="sort"
          defaultValue={sort}
          onChange={({ target }) => {
            const query = new URLSearchParams(show ? { show } : {});
            if (target.value) query.set("sort", target.value);
            startTransition(() => router.push(`/species?${query}`, { scroll: false }));
          }}
        >
          {Object.entries(options).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <noscript>
        <button className="button">Sorteren</button>
      </noscript>
    </form>
  );
}
