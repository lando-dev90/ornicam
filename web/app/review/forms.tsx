"use client";

import { type ReactNode, useActionState } from "react";
import { correctClip, saveCode } from "./actions";

export function CodeForm() {
  const [error, action, isPending] = useActionState(saveCode, null);
  return (
    <form className="code-form" action={action}>
      <label htmlFor="code">Code</label>
      <input
        id="code"
        name="code"
        type="password"
        className="review-field"
        autoComplete="off"
        required
      />
      <button className="button" disabled={isPending}>
        Bewaren
      </button>
      <p role="status">{!isPending && error}</p>
    </form>
  );
}

/** The buttons and fields in it choose a species for the clip, or undo that. */
export function CorrectionForm({
  clipId,
  hasCode,
  children,
}: {
  clipId: number;
  hasCode: boolean;
  children: ReactNode;
}) {
  const [error, action, isPending] = useActionState(correctClip.bind(null, clipId), null);
  return (
    <form className="review-form" action={action}>
      <fieldset disabled={!hasCode || isPending}>{children}</fieldset>
      <p role="status">{!isPending && error}</p>
    </form>
  );
}
