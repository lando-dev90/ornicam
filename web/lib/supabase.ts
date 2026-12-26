import { createClient } from "@supabase/supabase-js";

/** Client with public rights: it can read what row level security allows, and call a few functions. */
export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
