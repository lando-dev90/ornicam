"use server";

import { getSupabase } from "@/lib/supabase";

export type SyncResult = "started" | "too-soon" | "failed";

/** Asks Supabase to start the ingest workflow. The database limits how often that works. */
export async function startSync(): Promise<SyncResult> {
  const { data, error } = await getSupabase().rpc("start_ingest");
  if (error) {
    console.error(`Supabase: ${error.message}`);
    return "failed";
  }
  return data ? "started" : "too-soon";
}
