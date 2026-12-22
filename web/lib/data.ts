import { connection } from "next/server";
import { startOfDay } from "./format";
import { getSupabase } from "./supabase";

export const PAGE_SIZE = 24;
export const UNKNOWN = "onbekend";

export type SpeciesInfo = { name: string; nameEn: string | null; scientificName: string };

export type SeenSpecies = SpeciesInfo & { conf: number };

type SpeciesRow = { name_nl: string; name_en: string | null; scientific_name: string };

export type ClipSummary = {
  id: number;
  recordedAt: string;
  thumbUrl: string;
  camera: string;
  species: SeenSpecies[]; // main species first, empty when unknown
};

export type Clip = ClipSummary & {
  videoUrl: string;
  visitClips: ClipSummary[]; // all clips of the same visit, this one included
  top3: { name: string; conf: number }[];
  detections: { id: number; time: number; birdConf: number; species: SeenSpecies | null }[];
};

export type Visit = { cover: ClipSummary; startedAt: string; clipCount: number };

export type Filters = {
  species?: string;
  camera?: string;
  date?: string;
  page: number;
};

type ClipRow = {
  id: number;
  recorded_at: string;
  thumb_key: string;
  species_id: number | null;
  cameras: { name: string | null } | null;
  clip_species: {
    species_id: number;
    conf: number;
    crop_count: number;
    species: SpeciesRow;
  }[];
};

type VisitRow = { started_at: string; clip_ids: number[]; cover_clip_id: number };

const CLIP_COLUMNS =
  "id, recorded_at, thumb_key, species_id, cameras(name), " +
  "clip_species(species_id, conf, crop_count, species(name_nl, name_en, scientific_name))";

async function db() {
  await connection(); // always show current data
  return getSupabase();
}

function check(error: { message: string } | null) {
  if (error) throw new Error(`Supabase: ${error.message}`);
}

function publicUrl(key: string): string {
  const base = process.env.R2_PUBLIC_BASE_URL;
  if (!base) throw new Error("Set R2_PUBLIC_BASE_URL.");
  return `${base.replace(/\/$/, "")}/${key}`;
}

function toInfo(row: SpeciesRow): SpeciesInfo {
  return { name: row.name_nl, nameEn: row.name_en, scientificName: row.scientific_name };
}

function toSummary(row: ClipRow): ClipSummary {
  const isMain = (id: number) => Number(id === row.species_id);
  const seen = row.clip_species.toSorted(
    (a, b) => isMain(b.species_id) - isMain(a.species_id) || b.crop_count - a.crop_count,
  );
  return {
    id: row.id,
    recordedAt: row.recorded_at,
    thumbUrl: publicUrl(row.thumb_key),
    camera: row.cameras?.name ?? "Camera",
    species: seen.map((s) => ({ ...toInfo(s.species), conf: s.conf })),
  };
}

const isId = (value?: string) => /^\d{1,15}$/.test(value ?? "");

/** Visits, newest first. Filters that make no sense are ignored. */
export async function getVisits(filters: Filters) {
  const supabase = await db();
  const from = (filters.page - 1) * PAGE_SIZE;
  let query = supabase
    .from("visits")
    .select("started_at, clip_ids, cover_clip_id", { count: "exact" })
    .order("started_at", { ascending: false })
    .order("cover_clip_id", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (isId(filters.species)) query = query.contains("seen_species_ids", [filters.species]);
  if (filters.species === UNKNOWN) query = query.is("species_id", null);
  if (isId(filters.camera)) query = query.eq("camera_id", filters.camera);
  const start = startOfDay(filters.date ?? "");
  const end = startOfDay(filters.date ?? "", 1);
  if (start && end) query = query.gte("started_at", start).lt("started_at", end);

  const { data, error, count } = await query.overrideTypes<VisitRow[], { merge: false }>();
  // PGRST103: this page is past the last visit.
  if (error?.code === "PGRST103") return { visits: [], total: 0, pages: 1 };
  check(error);
  const rows = data ?? [];
  const covers = await getClipSummaries(
    supabase,
    rows.map((row) => row.cover_clip_id),
  );
  const visits: Visit[] = rows.flatMap((row) => {
    const cover = covers.find((clip) => clip.id === row.cover_clip_id);
    return cover ? [{ cover, startedAt: row.started_at, clipCount: row.clip_ids.length }] : [];
  });
  const total = count ?? 0;
  return { visits, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** The given clips, oldest first. */
async function getClipSummaries(
  supabase: ReturnType<typeof getSupabase>,
  ids: number[],
): Promise<ClipSummary[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("clips")
    .select(CLIP_COLUMNS)
    .in("id", ids)
    .order("recorded_at")
    .order("id")
    .overrideTypes<ClipRow[], { merge: false }>();
  check(error);
  return (data ?? []).map(toSummary);
}

export async function getClip(id: string): Promise<Clip | null> {
  if (!isId(id)) return null;
  const supabase = await db();
  type Row = ClipRow & {
    video_key: string;
    species_top3: { scientific_name: string; score: number }[] | null;
    detections: {
      id: number;
      frame_time_s: number;
      bird_conf: number;
      species_conf: number | null;
      species: SpeciesRow | null;
    }[];
  };
  const { data, error } = await supabase
    .from("clips")
    .select(
      CLIP_COLUMNS +
        ", video_key, species_top3, " +
        "detections(id, frame_time_s, bird_conf, species_conf, species(name_nl, name_en, scientific_name))",
    )
    .eq("status", "accepted")
    .eq("id", id)
    .order("frame_time_s", { referencedTable: "detections" })
    .maybeSingle()
    .overrideTypes<Row, { merge: false }>();
  check(error);
  if (!data) return null;

  const top3 = data.species_top3 ?? [];
  const [names, visit] = await Promise.all([
    supabase
      .from("species")
      .select("scientific_name, name_nl")
      .in(
        "scientific_name",
        top3.map((s) => s.scientific_name),
      ),
    supabase
      .from("visits")
      .select("clip_ids")
      .contains("clip_ids", [id])
      .maybeSingle()
      .overrideTypes<Pick<VisitRow, "clip_ids">, { merge: false }>(),
  ]);
  check(names.error ?? visit.error);
  const dutch = new Map(names.data?.map((s) => [s.scientific_name, s.name_nl]));
  return {
    ...toSummary(data),
    videoUrl: publicUrl(data.video_key),
    visitClips: await getClipSummaries(supabase, visit.data?.clip_ids ?? []),
    top3: top3.map((s) => ({
      name: dutch.get(s.scientific_name) ?? s.scientific_name,
      conf: s.score,
    })),
    detections: data.detections.map((d) => ({
      id: d.id,
      time: d.frame_time_s,
      birdConf: d.bird_conf,
      species: d.species && { ...toInfo(d.species), conf: d.species_conf ?? 0 },
    })),
  };
}

/** Species that were seen at least once, most clips first. */
export async function getSpecies() {
  const supabase = await db();
  type Row = SpeciesRow & {
    id: number;
    total: { count: number }[];
    latest: { clips: { recorded_at: string } }[];
  };
  const { data, error } = await supabase
    .from("species")
    .select(
      "id, name_nl, name_en, scientific_name, total:clip_species(count), " +
        "latest:clip_species(clips(recorded_at))",
    )
    .order("clips(recorded_at)", { referencedTable: "latest", ascending: false })
    .limit(1, { referencedTable: "latest" })
    .overrideTypes<Row[], { merge: false }>();
  check(error);
  return (data ?? [])
    .map((s) => ({
      id: s.id,
      ...toInfo(s),
      clipCount: s.total[0]?.count ?? 0,
      lastSeenAt: s.latest[0]?.clips.recorded_at ?? null,
    }))
    .filter((s) => s.clipCount > 0)
    .sort((a, b) => b.clipCount - a.clipCount || a.name.localeCompare(b.name, "nl"));
}

export async function getCameras(): Promise<{ id: number; name: string }[]> {
  const supabase = await db();
  const { data, error } = await supabase.from("cameras").select("id, name").order("name");
  check(error);
  return (data ?? []).map((c) => ({ id: c.id, name: c.name ?? "Camera" }));
}

export async function getStatus() {
  const supabase = await db();
  const [accounts, counts] = await Promise.all([
    supabase.from("account_status").select("*").order("id"),
    supabase.from("clip_status_counts").select("*"),
  ]);
  check(accounts.error ?? counts.error);
  return (accounts.data ?? []).map((a) => {
    const count = (status: string): number =>
      counts.data?.find((c) => c.account_id === a.id && c.status === status)?.clip_count ?? 0;
    return {
      id: a.id as string,
      name: (a.display_name ?? a.id) as string,
      needsLogin: a.auth_status === "needs_login",
      lastRunOk: a.last_run_status === "ok",
      lastRunAt: a.last_run_at as string | null,
      newestClipAt: a.newest_clip_at as string | null,
      counts: {
        accepted: count("accepted"),
        rejected: count("rejected_no_bird"),
        pending: count("pending"),
        error: count("error"),
      },
    };
  });
}
