"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getSupabase } from "@/lib/supabase";
import { CODE_COOKIE } from "./code-cookie";

const FAILED = "Het bewaren is mislukt. Probeer het later opnieuw.";
const WRONG_CODE = "Deze code klopt niet.";

/** Keeps the code on this device when it is right. Returns what went wrong, or null. */
export async function saveCode(_: string | null, form: FormData): Promise<string | null> {
  const code = String(form.get("code") ?? "").trim();
  const { data, error } = await getSupabase().rpc("check_review_code", { code });
  if (error) {
    console.error(`Supabase: ${error.message}`);
    return FAILED;
  }
  if (!data) return WRONG_CODE;
  (await cookies()).set(CODE_COOKIE, code, {
    path: "/review",
    maxAge: 365 * 24 * 3600,
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
  });
  return null;
}

/** Names the bird in a clip, or undoes that when no species is given. The database checks the code. */
export async function correctClip(
  clip: number,
  _: string | null,
  form: FormData,
): Promise<string | null> {
  const isUndo = form.has("undo");
  const species = Number(form.get("species") || form.get("other"));
  if (!isUndo && !species) return "Kies eerst een soort.";
  const store = await cookies();
  const { data, error } = await getSupabase().rpc("correct_clip", {
    code: store.get(CODE_COOKIE)?.value ?? "",
    clip,
    new_species: isUndo ? null : species,
  });
  if (error) {
    console.error(`Supabase: ${error.message}`);
    return FAILED;
  }
  if (!data) {
    store.delete({ name: CODE_COOKIE, path: "/review" }); // the code was changed
    return WRONG_CODE;
  }
  revalidatePath("/", "layout"); // the name shows on every page
  return null;
}
