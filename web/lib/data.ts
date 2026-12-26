import { connection } from "next/server";
import { dayOf, startOfDay } from "./format";
import { getSupabase } from "./supabase";

export const PAGE_SIZE = 24;
export const UNKNOWN = "onbekend";

export type SpeciesInfo = { name: string; nameEn: string | null; scientificName: string };

export type SeenSpecies = SpeciesInfo & { conf: number | null }; // null when a person chose it

type SpeciesRow = { name_nl: string; name_en: string | null; scientific_name: string };

export type ClipSummary = {
  id: number;
  recordedAt: string;
  thumbUrl: string;
  camera: string;
  species: SeenSpecies[]; // main species first, empty when unknown
  guesses: { name: string; conf: number }[]; // what the model thought of most, best first
};

export type Clip = ClipSummary & {
  videoUrl: string;
  detections: { id: number; time: number; birdConf: number; species: SeenSpecies | null }[];
};

export type Visit = {
  cover: ClipSummary;
  firstClipId: number;
  startedAt: string;
  clipCount: number;
  isNewSpecies: boolean; // the first time this species was seen
};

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
  species_top3: { scientific_name: string; score: number }[] | null;
  cameras: { name: string | null } | null;
  clip_species: {
    species_id: number;
    conf: number | null;
    crop_count: number;
    species: SpeciesRow;
  }[];
};

type VisitRow = { started_at: string; clip_ids: number[]; cover_clip_id: number };

const CLIP_COLUMNS =
  "id, recorded_at, thumb_key, species_id, species_top3, cameras(name), " +
  "clip_species(species_id, conf, crop_count, species(name_nl, name_en, scientific_name))";

type Supabase = ReturnType<typeof getSupabase>;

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

type DutchNames = Map<string, string>;

async function getDutchNames(supabase: Supabase): Promise<DutchNames> {
  const { data, error } = await supabase.from("species").select("scientific_name, name_nl");
  check(error);
  return new Map(data?.map((s) => [s.scientific_name, s.name_nl]));
}

function toSummary(row: ClipRow, dutch: DutchNames): ClipSummary {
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
    guesses: (row.species_top3 ?? []).map((s) => ({
      name: dutch.get(s.scientific_name) ?? s.scientific_name,
      conf: s.score,
    })),
  };
}

const isId = (value?: string) => /^\d{1,15}$/.test(value ?? "");

type VisitFilters = Omit<Filters, "page">;

/** The visits that match. Filters that make no sense are ignored. */
function queryVisits(supabase: Supabase, filters: VisitFilters, countOnly = false) {
  let query = supabase
    .from("visits")
    .select("started_at, clip_ids, cover_clip_id", { count: "exact", head: countOnly });
  if (isId(filters.species)) query = query.contains("seen_species_ids", [filters.species]);
  if (filters.species === UNKNOWN) query = query.is("species_id", null);
  if (isId(filters.camera)) query = query.eq("camera_id", filters.camera);
  const start = startOfDay(filters.date ?? "");
  const end = startOfDay(filters.date ?? "", 1);
  if (start && end) query = query.gte("started_at", start).lt("started_at", end);
  return query;
}

/** One page of visits, newest first, grouped by day. */
export async function getVisits({ page, ...filters }: Filters) {
  const supabase = await db();
  const from = (page - 1) * PAGE_SIZE;
  const { data, error, count } = await queryVisits(supabase, filters)
    .order("started_at", { ascending: false })
    .order("cover_clip_id", { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
    .overrideTypes<VisitRow[], { merge: false }>();
  // PGRST103: this page is past the last visit.
  if (error?.code === "PGRST103") return { days: [], total: 0, pages: 1 };
  check(error);
  const visits = await toVisits(supabase, data ?? []);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const byDay = Map.groupBy(visits, (visit) => dayOf(visit.startedAt));
  const days = await Promise.all(
    [...byDay].map(async ([day, visits], i) => {
      // The first and last day can continue on another page.
      const isCut = (i === 0 && page > 1) || (i === byDay.size - 1 && page < pages);
      if (!isCut) return { day, visits, total: visits.length };
      const all = await queryVisits(supabase, { ...filters, date: day }, true);
      check(all.error);
      return { day, visits, total: all.count ?? visits.length };
    }),
  );
  return { days, total, pages };
}

/** All visits of the last day that had any, oldest first. Null when there are none at all. */
export async function getLastDay() {
  const supabase = await db();
  const newest = await supabase
    .from("visits")
    .select("started_at")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  check(newest.error);
  if (!newest.data) return null;
  const day = dayOf(newest.data.started_at);
  const { data, error } = await queryVisits(supabase, { date: day })
    .order("started_at")
    .order("cover_clip_id")
    .overrideTypes<VisitRow[], { merge: false }>();
  check(error);
  return { day, visits: await toVisits(supabase, data ?? []) };
}

/** The visit before this moment, or null. */
export async function getPreviousVisit(startedAt: string): Promise<Visit | null> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("visits")
    .select("started_at, clip_ids, cover_clip_id")
    .lt("started_at", startedAt)
    .order("started_at", { ascending: false })
    .limit(1)
    .overrideTypes<VisitRow[], { merge: false }>();
  check(error);
  const [visit] = await toVisits(supabase, data ?? []);
  return visit ?? null;
}

async function toVisits(supabase: Supabase, rows: VisitRow[]): Promise<Visit[]> {
  if (!rows.length) return [];
  const [clips, dutch, firstClips] = await Promise.all([
    supabase
      .from("clips")
      .select(CLIP_COLUMNS)
      .in(
        "id",
        rows.map((row) => row.cover_clip_id),
      )
      .overrideTypes<ClipRow[], { merge: false }>(),
    getDutchNames(supabase),
    getFirstClips(supabase),
  ]);
  check(clips.error);
  const covers = new Map(clips.data?.map((clip) => [clip.id, clip]));
  return rows.flatMap((row) => {
    const cover = covers.get(row.cover_clip_id);
    if (!cover) return [];
    const firstOfSpecies = firstClips.get(cover.species_id ?? 0);
    return [
      {
        cover: toSummary(cover, dutch),
        firstClipId: row.clip_ids[0],
        startedAt: row.started_at,
        clipCount: row.clip_ids.length,
        isNewSpecies: firstOfSpecies !== undefined && row.clip_ids.includes(firstOfSpecies),
      },
    ];
  });
}

/** Per species id, the first clip where it was the main species. */
async function getFirstClips(supabase: Supabase): Promise<Map<number, number>> {
  const { data, error } = await supabase
    .from("species")
    .select("id, first:clips!clips_species_id_fkey(id)")
    .order("recorded_at", { referencedTable: "first" })
    .limit(1, { referencedTable: "first" })
    .overrideTypes<{ id: number; first: { id: number }[] }[], { merge: false }>();
  check(error);
  return new Map((data ?? []).flatMap((s) => (s.first[0] ? [[s.id, s.first[0].id]] : [])));
}

/** All clips of the visit that this clip belongs to, oldest first. Empty if unknown. */
export async function getVisitClips(clipId: string): Promise<Clip[]> {
  if (!isId(clipId)) return [];
  const supabase = await db();
  const visit = await supabase
    .from("visits")
    .select("clip_ids")
    .contains("clip_ids", [clipId])
    .maybeSingle()
    .overrideTypes<Pick<VisitRow, "clip_ids">, { merge: false }>();
  check(visit.error);
  if (!visit.data) return [];

  type Row = ClipRow & {
    video_key: string;
    detections: {
      id: number;
      frame_time_s: number;
      bird_conf: number;
      species_conf: number | null;
      species: SpeciesRow | null;
    }[];
  };
  const [clips, dutch] = await Promise.all([
    supabase
      .from("clips")
      .select(
        CLIP_COLUMNS +
          ", video_key, detections(id, frame_time_s, bird_conf, " +
          "species_conf, species(name_nl, name_en, scientific_name))",
      )
      .in("id", visit.data.clip_ids)
      .order("recorded_at")
      .order("id")
      .order("frame_time_s", { referencedTable: "detections" })
      .overrideTypes<Row[], { merge: false }>(),
    getDutchNames(supabase),
  ]);
  check(clips.error);
  return (clips.data ?? []).map((row) => ({
    ...toSummary(row, dutch),
    videoUrl: publicUrl(row.video_key),
    detections: row.detections.map((d) => ({
      id: d.id,
      time: d.frame_time_s,
      birdConf: d.bird_conf,
      species: d.species && { ...toInfo(d.species), conf: d.species_conf ?? 0 },
    })),
  }));
}

type StatsRow = SpeciesRow & {
  id: number;
  visit_count: number;
  clip_count: number;
  first_seen_at: string | null;
  last_seen_at: string | null;
};

const STATS_COLUMNS =
  "id, scientific_name, name_nl, name_en, visit_count, clip_count, first_seen_at, last_seen_at";

export type SpeciesStats = SpeciesInfo & {
  id: number;
  visitCount: number;
  clipCount: number;
  seen: { firstAt: string; lastAt: string } | null; // null when not seen yet
};

function toStats(row: StatsRow): SpeciesStats {
  return {
    id: row.id,
    ...toInfo(row),
    visitCount: row.visit_count,
    clipCount: row.clip_count,
    seen:
      row.first_seen_at && row.last_seen_at
        ? { firstAt: row.first_seen_at, lastAt: row.last_seen_at }
        : null,
  };
}

/** All species of the list, also those not seen yet. Most visits first. */
export async function getSpecies(): Promise<SpeciesStats[]> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("species_stats")
    .select(STATS_COLUMNS)
    .order("visit_count", { ascending: false })
    .order("clip_count", { ascending: false })
    .order("id")
    .overrideTypes<StatsRow[], { merge: false }>();
  check(error);
  return (data ?? []).map(toStats);
}

const PHOTOS = 4;
const LATEST_VISITS = 5;

/** Everything for the page of one species, or null when it doesn't exist. */
export async function getSpeciesPage(id: string) {
  if (!isId(id)) return null;
  const supabase = await db();
  const [stats, today, hours, photos, latest] = await Promise.all([
    supabase
      .from("species_stats")
      .select(STATS_COLUMNS)
      .eq("id", id)
      .maybeSingle()
      .overrideTypes<StatsRow, { merge: false }>(),
    supabase
      .from("clip_species")
      .select("clip_id, clips!inner(recorded_at)", { count: "exact", head: true })
      .eq("species_id", id)
      .gte("clips.recorded_at", startOfDay(dayOf(new Date()))!),
    supabase
      .from("species_hours")
      .select("hour, visit_count")
      .eq("species_id", id)
      .order("hour")
      .overrideTypes<{ hour: number; visit_count: number }[], { merge: false }>(),
    supabase
      .from("species_photos")
      .select("clip_id, recorded_at, best_crop_key, species_conf")
      .eq("species_id", id)
      .order("species_conf", { ascending: false, nullsFirst: false })
      .limit(PHOTOS)
      .overrideTypes<
        {
          clip_id: number;
          recorded_at: string;
          best_crop_key: string;
          species_conf: number | null;
        }[],
        { merge: false }
      >(),
    queryVisits(supabase, { species: id })
      .order("started_at", { ascending: false })
      .limit(LATEST_VISITS)
      .overrideTypes<VisitRow[], { merge: false }>(),
  ]);
  check(stats.error ?? today.error ?? hours.error ?? photos.error ?? latest.error);
  if (!stats.data) return null;
  return {
    species: toStats(stats.data),
    clipsToday: today.count ?? 0,
    hours: (hours.data ?? []).map((h) => ({ hour: h.hour, visits: h.visit_count })),
    photos: (photos.data ?? []).map((p) => ({
      clipId: p.clip_id,
      url: publicUrl(p.best_crop_key),
      recordedAt: p.recorded_at,
      conf: p.species_conf,
    })),
    visits: await toVisits(supabase, latest.data ?? []),
  };
}

export const DAYS_SHOWN = 14;
export const WEEKS_SHOWN = 10;

/** Counts for the statistics page. Null when there are no visits at all. */
export async function getStatistics() {
  const supabase = await db();
  const [total, unknown, clips, hours, weeks, firstDay, days, species] = await Promise.all([
    queryVisits(supabase, {}, true),
    queryVisits(supabase, { species: UNKNOWN }, true),
    supabase.from("clips").select("id", { count: "exact", head: true }).eq("status", "accepted"),
    supabase
      .from("visit_hours")
      .select("hour, visit_count")
      .order("hour")
      .overrideTypes<{ hour: number; visit_count: number }[], { merge: false }>(),
    supabase
      .from("visit_weeks")
      .select("week, visit_count")
      .order("week", { ascending: false })
      .limit(WEEKS_SHOWN)
      .overrideTypes<{ week: string; visit_count: number }[], { merge: false }>(),
    supabase.from("visit_days").select("day").order("day").limit(1).maybeSingle(),
    supabase
      .from("visit_days")
      .select("day, first_at, last_at")
      .order("day", { ascending: false })
      .limit(DAYS_SHOWN)
      .overrideTypes<{ day: string; first_at: string; last_at: string }[], { merge: false }>(),
    getSpecies(),
  ]);
  check(total.error ?? unknown.error ?? clips.error ?? hours.error);
  check(weeks.error ?? firstDay.error ?? days.error);
  if (!firstDay.data) return null;
  return {
    firstDay: firstDay.data.day as string,
    visitCount: total.count ?? 0,
    unknownCount: unknown.count ?? 0,
    clipCount: clips.count ?? 0,
    hours: (hours.data ?? []).map((h) => ({ hour: h.hour, visits: h.visit_count })),
    weeks: new Map((weeks.data ?? []).map((w) => [w.week, w.visit_count])), // by Monday
    days: new Map(
      (days.data ?? []).map((d) => [d.day, { firstAt: d.first_at, lastAt: d.last_at }]),
    ),
    species: species.filter((s) => s.seen),
  };
}

export async function getCameras(): Promise<{ id: number; name: string }[]> {
  const supabase = await db();
  const { data, error } = await supabase.from("cameras").select("id, name").order("name");
  check(error);
  return (data ?? []).map((c) => ({ id: c.id, name: c.name ?? "Camera" }));
}

const CORRECTIONS_SHOWN = 5;

/** Clips without a species, newest first, and the last ones that a person named. */
export async function getReview() {
  const supabase = await db();
  type Row = Pick<ClipRow, "id" | "recorded_at" | "thumb_key" | "species_top3"> & {
    video_key: string;
  };
  type CorrectedRow = { id: number; recorded_at: string; species: { name_nl: string } };
  const [unknown, corrected, species] = await Promise.all([
    supabase
      .from("clips")
      .select("id, recorded_at, thumb_key, video_key, species_top3", { count: "exact" })
      .eq("status", "accepted")
      .is("species_id", null)
      .order("recorded_at", { ascending: false })
      .limit(PAGE_SIZE)
      .overrideTypes<Row[], { merge: false }>(),
    supabase
      .from("clips")
      .select("id, recorded_at, species!clips_species_id_fkey(name_nl)")
      .not("corrected_at", "is", null)
      .order("corrected_at", { ascending: false })
      .limit(CORRECTIONS_SHOWN)
      .overrideTypes<CorrectedRow[], { merge: false }>(),
    getSpecies(),
  ]);
  check(unknown.error ?? corrected.error);
  return {
    total: unknown.count ?? 0,
    clips: (unknown.data ?? []).map((row) => ({
      id: row.id,
      recordedAt: row.recorded_at,
      thumbUrl: publicUrl(row.thumb_key),
      videoUrl: publicUrl(row.video_key),
      guesses: (row.species_top3 ?? []).flatMap(({ scientific_name, score }) => {
        const match = species.find((s) => s.scientificName === scientific_name);
        return match ? [{ species: match, conf: score }] : [];
      }),
    })),
    corrected: (corrected.data ?? []).map((row) => ({
      id: row.id,
      recordedAt: row.recorded_at,
      name: row.species.name_nl,
    })),
    species: species.toSorted((a, b) => a.name.localeCompare(b.name, "nl")),
  };
}

/** How many clips have no species. */
export async function getReviewCount(): Promise<number> {
  const supabase = await db();
  const { count, error } = await supabase
    .from("clips")
    .select("id", { count: "exact", head: true })
    .eq("status", "accepted")
    .is("species_id", null);
  check(error);
  return count ?? 0;
}

export async function getStatus() {
  const supabase = await db();
  const [accounts, counts] = await Promise.all([
    supabase.from("account_status").select("*").order("id"),
    supabase.from("clip_status_counts").select("*"),
  ]);
  check(accounts.error ?? counts.error);
  return (accounts.data ?? []).map((a, i) => {
    const count = (status: string): number =>
      counts.data?.find((c) => c.account_id === a.id && c.status === status)?.clip_count ?? 0;
    return {
      id: a.id as string,
      name: (a.display_name ?? a.id) as string,
      icon: i === 0 ? 1 : 2,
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
