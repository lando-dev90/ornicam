import { createClient } from "@supabase/supabase-js";

/** Read-only client. Row level security decides what it can see. */
export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
