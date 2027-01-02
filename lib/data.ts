"use client";
/**
 * Data hooks for the host app and public booking pages.
 * Everything here reads from and writes to Supabase. Signed out → empty lists.
 */
import { toast } from "sonner";
import * as React from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { currentFbUser, fbAuth, fbDb } from "@/lib/firebase/client";
import { fbApi } from "@/lib/firebase/api";
import { doc, getDoc } from "firebase/firestore";
import { currentOwnerId, forgetTeams, readActing, useWorkspace } from "@/lib/team";
import { type BookingStatus } from "@/lib/mock-data";
import { defaultWeekly, hoursOn, limitOf, windowDaysOf, type Span, type WeeklyHours } from "@/lib/hours";

export type EventTypeRow = {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  duration: number;
  location: string;
  kind: string;
  capacity?: number | null;
  price: number; // minor units
  currency: string;
  active: boolean;
  bookings?: number;
  color?: string;
  /** Minutes kept free around each booking, and how many hours ahead someone must book. */
  bufferBefore?: number;
  bufferAfter?: number;
  minNoticeHours?: number;
  questions?: EventQuestion[];
  settings?: Record<string, unknown>;
  /** How many days ahead it can be booked. */
  windowDays?: number | null;
  /** Changed on its page since it was made. */
  edited?: boolean;
  requiresApproval?: boolean;
};
export type EventQuestion = { label: string; type: "text" | "dropdown" | "checkbox" | "file"; required: boolean };

export type BookingRow = {
  id: string;
  /** The call it happens in: a group time shares one room. */
  room?: string;
  name: string;
  email: string;
  event: string;
  start: string;
  status: BookingStatus;
  amount: number;
  method?: string;
  noShowRisk?: "low" | "medium" | "high";
  phone?: string | null;
  whatsappSentAt?: string | null;
  /** What they wrote on the booking form. */
  answers?: Record<string, string | boolean> | null;
};

export type Profile = { id: string; full_name: string | null; username: string | null; timezone: string | null; industry?: string | null; avatar_url?: string | null; headline?: string | null; bio?: string | null; languages?: string | null; website?: string | null; calendar_ics_url?: string | null };
export type { WeeklyHours };

const colors = ["bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-1"];

type DbEventType = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  duration_min: number;
  location: string;
  kind: string;
  capacity: number | null;
  price_minor: number;
  currency: string;
  is_active: boolean;
  buffer_before?: number | null;
  buffer_after?: number | null;
  min_notice_hours?: number | null;
  questions?: EventQuestion[] | null;
  settings?: Record<string, unknown> | null;
  updated_at?: string | null;
  requires_approval?: boolean | null;
};
const fromDbEvent = (e: DbEventType, i: number): EventTypeRow => ({
  id: e.id,
  slug: e.slug,
  title: e.title,
  description: e.description,
  duration: e.duration_min,
  location: e.location,
  kind: e.kind,
  capacity: e.capacity,
  price: Number(e.price_minor),
  currency: e.currency,
  active: e.is_active,
  color: colors[i % colors.length],
  bufferBefore: e.buffer_before ?? 0,
  bufferAfter: e.buffer_after ?? 0,
  minNoticeHours: e.min_notice_hours ?? 0,
  questions: Array.isArray(e.questions) ? e.questions : [],
  settings: e.settings ?? {},
  windowDays: windowDaysOf(e.settings?.window),
  edited: !!e.updated_at,
  requiresApproval: !!e.requires_approval,
});

/** Current user + profile. `live` is true when real data is in use. */
const reported = new Set<string>();
/** Show database problems instead of silently showing empty pages. */
export function reportDbError(what: string, error: { message: string; code?: string }) {
  console.error(`[Zora] loading ${what} failed`, error);
  if (reported.has(what)) return;
  reported.add(what);
  const hint = error.code === "42P01" || error.code === "42703" || /does not exist|schema cache/i.test(error.message) ? "A database migration hasn’t been run yet. Run the files in supabase/migrations in the Supabase SQL Editor." : error.message;
  toast.error(`Couldn’t load ${what}`, { description: hint, duration: 12000 });
}

/** Bookings on Firebase go through the server (/api/booking). */
export const fbBooking = <T,>(body: Record<string, unknown> | null, qs = "") => fbApi<T>(`/api/booking${qs}`, body);

type Sess = { user: User | null; profile: Profile | null };
let fbSess: Sess | null = null;
let fbSessAsked: Promise<Sess> | null = null;
/** The signed-in person plus their profiles/{uid} doc, shaped like the old Supabase user. */
function fbSession(): Promise<Sess> {
  watchAccount();
  fbSessAsked ??= currentFbUser().then(async (u) => {
    let profile: Profile | null = null;
    if (u) {
      const snap = await getDoc(doc(fbDb()!, "profiles", u.uid)).catch(() => null);
      profile = { id: u.uid, full_name: null, username: null, timezone: null, ...((snap?.data() as Partial<Profile>) ?? {}) } as Profile;
      if (!profile.full_name) profile = { ...profile, full_name: u.displayName || u.email?.split("@")[0] || null };
    }
    const user = u ? ({ id: u.uid, email: u.email ?? undefined, user_metadata: { full_name: u.displayName ?? undefined }, app_metadata: {}, aud: "authenticated", created_at: u.metadata.creationTime ?? "" } as unknown as User) : null;
    return (fbSess = { user, profile });
  });
  return fbSessAsked;
}
/**
 * What the booking screens showed last, so coming back to one shows it straight away while it is read again.
 * Kept in memory only, per person and workspace, and forgotten when the account changes.
 */
const seen = new Map<string, unknown>();
const seenKey = (what: string) => (fbSess?.user ? `${what}:${fbSess.user.id}:${readActing() ?? ""}` : null);
function recall<T>(what: string): T | undefined {
  const k = seenKey(what);
  return k ? (seen.get(k) as T | undefined) : undefined;
}
function remember(what: string, v: unknown) {
  const k = seenKey(what);
  if (k) seen.set(k, v);
}
let watching = false;
/** Signing out, or in as someone else, drops everything remembered about the last person. */
function watchAccount() {
  if (watching) return;
  watching = true;
  fbAuth()?.onAuthStateChanged((u) => {
    if (!fbSess || (u?.uid ?? null) === (fbSess.user?.id ?? null)) return;
    resetSession();
    seen.clear();
    forgetTeams();
  });
}
/** Call after the profile is edited or the person signs out, so screens read it fresh. */
export function resetSession() {
  fbSess = null;
  fbSessAsked = null;
}

export function useSession() {
  const [state, setState] = React.useState<{ user: User | null; profile: Profile | null; loading: boolean }>(() => (fbSess ? { ...fbSess, loading: false } : { user: null, profile: null, loading: true }));
  React.useEffect(() => {
    let alive = true;
    if (isFirebaseConfigured) {
      // Firebase: asked once and shared, so moving between screens never waits on it again.
      void fbSession().then((v) => alive && setState({ ...v, loading: false }));
      return () => {
        alive = false;
      };
    }
    const supabase = getSupabase();
    if (!supabase) return setState({ user: null, profile: null, loading: false });
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      let profile: Profile | null = null;
      if (user) {
        const res = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
        if (res.error) reportDbError("your profile", res.error);
        profile = (res.data as Profile | null) ?? null;
        // Name saved at sign-up (email form) or by Google/Apple.
        const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
        const metaName = (meta.full_name || meta.name || "").trim() || null;
        if (!res.error && !profile) {
          // Profile row missing (account made before the database was set up): create it.
          const ins = await supabase.from("profiles").upsert({ id: user.id, email: user.email, full_name: metaName }).select("id, full_name, username, timezone").maybeSingle();
          profile = (ins.data as Profile | null) ?? { id: user.id, full_name: metaName, username: null, timezone: null };
        } else if (profile && !profile.full_name && metaName) {
          await supabase.from("profiles").update({ full_name: metaName }).eq("id", user.id);
          profile = { ...profile, full_name: metaName };
        }
        if (profile && !profile.full_name) profile = { ...profile, full_name: user.email?.split("@")[0] ?? null };
      }
      if (alive) setState({ user, profile, loading: false });
    });
    return () => {
      alive = false;
    };
  }, []);
  return { ...state, live: !!state.user };
}

/** Reading again after it failed. `failed` is never the same as having nothing. */
function useRetry() {
  const [failed, setFailed] = React.useState(false);
  const [tick, setTick] = React.useState(0);
  const retry = React.useCallback(() => (setFailed(false), setTick((t) => t + 1)), []);
  return { failed, setFailed, tick, retry };
}

/** The change to a booking type still on its way to the server: reading waits for it, so it never comes back undone. */
let savingType: Promise<unknown> = Promise.resolve();

/** Nothing read yet, which is not the same as having none. */
const NONE: never[] = [];

export function useEventTypes() {
  const { user, loading: sessionLoading0 } = useSession();
  const ws = useWorkspace(user);
  const sessionLoading = sessionLoading0 || !ws.ready;
  const owner = ws.ownerId;
  const [rows, setRows] = React.useState<EventTypeRow[]>(() => recall("events") ?? NONE);
  const [loading, setLoading] = React.useState(() => !recall("events"));
  const { failed, setFailed, tick, retry } = useRetry();
  React.useEffect(() => void (rows !== NONE && remember("events", rows)), [rows]);
  const live = !!user;

  React.useEffect(() => {
    if (sessionLoading) return;
    if (isFirebaseConfigured && user) {
      let alive = true;
      setLoading(!recall("events"));
      void savingType
        .then(() => fbBooking<{ rows: DbEventType[] }>(null, "?mine=events"))
        .then((j) => alive && setRows(j.rows.map(fromDbEvent)))
        .catch((e) => (console.error("[Zora] booking types", e), alive && setFailed(true)))
        .finally(() => alive && setLoading(false));
      return () => void (alive = false);
    }
    const supabase = getSupabase();
    if (!supabase || !user) {
      setRows([]);
      setLoading(false);
      return;
    }
    supabase
      .from("event_types")
      .select("*")
      .eq("owner_id", owner ?? user.id)
      .order("created_at")
      .then(({ data, error }) => {
        if (error) reportDbError("event types", error);
        setRows(((data as DbEventType[]) ?? []).map(fromDbEvent));
        setLoading(false);
      });
  }, [sessionLoading, user, owner, tick, setFailed]);

  const setActive = React.useCallback(
    async (id: string, active: boolean) => {
      setRows((r) => r.map((e) => (e.id === id ? { ...e, active } : e)));
      if (live && isFirebaseConfigured) return void (await fbBooking({ action: "setActive", id, active }));
      const supabase = getSupabase();
      if (live && supabase) {
        const { error } = await supabase.from("event_types").update({ is_active: active }).eq("id", id);
        if (error) throw error;
      }
    },
    [live]
  );
  /** Shows the change at once and saves it; throws if it couldn't be saved. */
  const update = React.useCallback(async (id: string, show: Partial<EventTypeRow>, values: Record<string, unknown> | null) => {
    setRows((r) => r.map((e) => (e.id === id ? { ...e, ...show, edited: true } : e)));
    if (values) {
      const p = savingType.then(() => fbBooking({ action: "updateEvent", id, values }));
      savingType = p.catch(() => {});
      await p;
    }
  }, []);
  const removeType = React.useCallback(async (id: string) => {
    await fbBooking({ action: "deleteEvent", id });
    setRows((r) => r.filter((e) => e.id !== id));
  }, []);
  // Something that failed to load but is still remembered is worth showing.
  return { rows, loading, failed: failed && rows === NONE, retry, live, setActive, update, removeType };
}

export async function createEventType(values: {
  title: string;
  slug: string;
  description?: string;
  duration: number;
  location: string;
  kind: string;
  capacity?: number;
  paid: boolean;
  price?: number;
  currency: string;
  requiresApproval: boolean;
  bufferBefore: number;
  bufferAfter: number;
  minNoticeHours: number;
  questions: unknown[];
  settings: Record<string, unknown>;
}): Promise<{ live: boolean; id?: string }> {
  if (isFirebaseConfigured) {
    if (!(await currentFbUser())) return { live: false };
    return { live: true, id: (await fbBooking<{ id: string }>({ action: "createEvent", values })).id };
  }
  const supabase = getSupabase();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return { live: false };
  const { data, error } = await supabase.from("event_types").insert({
    owner_id: await currentOwnerId(user.id),
    slug: values.slug,
    title: values.title,
    description: values.description,
    duration_min: values.duration,
    location: values.location,
    kind: values.kind,
    capacity: values.kind === "group" ? values.capacity : null,
    price_minor: values.paid ? Math.round((values.price ?? 0) * 100) : 0,
    currency: values.currency,
    requires_approval: values.requiresApproval,
    buffer_before: values.bufferBefore,
    buffer_after: values.bufferAfter,
    min_notice_hours: values.minNoticeHours,
    questions: values.questions,
    settings: values.settings,
  }).select("id").single();
  if (error) throw new Error(error.code === "23505" ? "You already have an event with this link. Change the link." : error.message);
  return { live: true, id: (data as { id: string } | null)?.id };
}

export function useBookings() {
  const { user, loading: sessionLoading0 } = useSession();
  const ws = useWorkspace(user);
  const sessionLoading = sessionLoading0 || !ws.ready;
  const owner = ws.ownerId;
  const [rows, setRows] = React.useState<BookingRow[]>(() => recall("bookings") ?? NONE);
  const [loading, setLoading] = React.useState(() => !recall("bookings"));
  const { failed, setFailed, tick, retry } = useRetry();
  React.useEffect(() => void (rows !== NONE && remember("bookings", rows)), [rows]);
  const live = !!user;

  React.useEffect(() => {
    if (sessionLoading) return;
    if (isFirebaseConfigured && user) {
      setLoading(!recall("bookings"));
      type F = { id: string; room?: string; invitee_name: string; invitee_email: string; event_title?: string; start_at: string; status: BookingStatus; amount_minor: number; payment_method: string | null; invitee_phone?: string | null; whatsapp_sent_at?: string | null; answers?: Record<string, string | boolean> | null };
      void fbBooking<{ rows: F[] }>(null, "?mine=bookings")
        .then((j) => setRows(j.rows.map((b) => ({ id: b.id, room: b.room ?? b.id, name: b.invitee_name, email: b.invitee_email, event: b.event_title ?? "Booking", start: b.start_at, status: b.status, amount: Number(b.amount_minor), method: b.payment_method ?? undefined, phone: b.invitee_phone ?? null, whatsappSentAt: b.whatsapp_sent_at ?? null, answers: b.answers ?? null }))))
        .catch((e) => (console.error("[Zora] bookings", e), setFailed(true)))
        .finally(() => setLoading(false));
      return;
    }
    const supabase = getSupabase();
    if (!supabase || !user) {
      setRows([]);
      setLoading(false);
      return;
    }
    supabase
      .from("bookings")
      .select("*, event_types(title)")
      .eq("host_id", owner ?? user.id)
      .order("start_at")
      .then(({ data, error }) => {
        if (error) reportDbError("bookings", error);
        type Row = { id: string; invitee_name: string; invitee_email: string; start_at: string; status: BookingStatus; amount_minor: number; payment_method: string | null; invitee_phone?: string | null; whatsapp_sent_at?: string | null; answers?: Record<string, string | boolean> | null; event_types: { title: string } | { title: string }[] | null };
        setRows(
          ((data as Row[]) ?? []).map((b) => ({
            id: b.id,
            name: b.invitee_name,
            email: b.invitee_email,
            event: (Array.isArray(b.event_types) ? b.event_types[0]?.title : b.event_types?.title) ?? "Booking",
            start: b.start_at,
            status: b.status,
            amount: Number(b.amount_minor),
            method: b.payment_method ?? undefined,
            phone: b.invitee_phone ?? null,
            whatsappSentAt: b.whatsapp_sent_at ?? null,
            answers: b.answers ?? null,
          }))
        );
        setLoading(false);
      });
  }, [sessionLoading, user, owner, tick, setFailed]);

  const setStatus = React.useCallback(
    async (id: string, status: BookingStatus) => {
      const before = rows;
      setRows((r) => r.map((b) => (b.id === id ? { ...b, status } : b)));
      if (live && isFirebaseConfigured) {
        try {
          await fbBooking({ action: "setStatus", id, status });
        } catch (e) {
          setRows(before);
          throw e;
        }
        return;
      }
      const supabase = getSupabase();
      if (live && supabase) {
        const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
        if (error) {
          setRows(before);
          throw error;
        }
      }
    },
    [live, rows]
  );
  return { rows, loading, failed: failed && rows === NONE, retry, live, setStatus };
}

export function useAvailability() {
  const { user, loading: sessionLoading0 } = useSession();
  const ws = useWorkspace(user);
  const sessionLoading = sessionLoading0 || !ws.ready;
  const owner = ws.ownerId ?? user?.id;
  type Hours = { weekly: WeeklyHours; timezone: string; daysOff: string[]; special: Record<string, Span[]>; dailyLimit: number | null };
  const { failed, setFailed, tick, retry } = useRetry();
  const [weekly, setWeekly] = React.useState<WeeklyHours>(() => recall<Hours>("hours")?.weekly ?? defaultWeekly);
  const [timezone, setTimezone] = React.useState(() => recall<Hours>("hours")?.timezone ?? "Africa/Lagos");
  const [daysOff, setDaysOff] = React.useState<string[]>(() => recall<Hours>("hours")?.daysOff ?? []);
  const [special, setSpecial] = React.useState<Record<string, Span[]>>(() => recall<Hours>("hours")?.special ?? {});
  const [dailyLimit, setDailyLimit] = React.useState<number | null>(() => recall<Hours>("hours")?.dailyLimit ?? null);
  const [loading, setLoading] = React.useState(() => !recall("hours"));
  React.useEffect(() => void (!loading && !failed && remember("hours", { weekly, timezone, daysOff, special, dailyLimit })), [loading, failed, weekly, timezone, daysOff, special, dailyLimit]);
  const live = !!user;
  React.useEffect(() => {
    if (sessionLoading) return;
    if (!user) return setLoading(false);
    if (isFirebaseConfigured) {
      setLoading(!recall("hours"));
      return void fbBooking<{ row: { weekly: WeeklyHours; timezone: string; days_off?: string[]; special?: Record<string, Span[]>; daily_limit?: number | null } | null }>(null, "?mine=availability")
        .then(({ row }) => {
          if (!row) return;
          setWeekly(row.weekly);
          setTimezone(row.timezone);
          setDaysOff(row.days_off ?? []);
          setSpecial(row.special ?? {});
          setDailyLimit(limitOf(row.daily_limit));
        })
        .catch((e) => (console.error("[Zora] hours", e), setFailed(true)))
        .finally(() => setLoading(false));
    }
    getSupabase()
      ?.from("availability")
      .select("*")
      .eq("owner_id", owner!)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setWeekly(data.weekly as WeeklyHours);
          setTimezone(data.timezone);
          setDaysOff((data.days_off as string[] | null) ?? []);
        }
        setLoading(false);
      });
  }, [sessionLoading, user, owner, tick, setFailed]);
  const save = React.useCallback(async (patch: Partial<Hours> = {}) => {
    if (isFirebaseConfigured) {
      if (!live) return { live: false };
      await fbBooking({ action: "saveAvailability", weekly, timezone, daysOff, special, dailyLimit, ...patch });
      return { live: true };
    }
    const supabase = getSupabase();
    if (!live || !supabase || !user) return { live: false };
    const { error } = await supabase.from("availability").upsert({ owner_id: owner ?? user.id, weekly, timezone, days_off: daysOff, updated_at: new Date().toISOString() });
    if (error) throw error;
    return { live: true };
  }, [live, user, owner, weekly, timezone, daysOff, special, dailyLimit]);
  return { weekly, setWeekly, timezone, setTimezone, daysOff, setDaysOff, special, setSpecial, dailyLimit, setDailyLimit, save, live, loading, failed: failed && !recall("hours"), retry };
}

/* ---------- Public booking pages ---------- */

export type PublicHost = { id: string | null; name: string; avatar?: string | null; headline?: string | null; bio?: string | null; languages?: string | null; website?: string | null; username: string; timezone: string; events: EventTypeRow[]; weekly: WeeklyHours; daysOff: string[]; special?: Record<string, Span[]>; live: boolean };

/** null: nobody has this link. Throws when it couldn’t be read, which is not the same thing. */
export async function loadPublicHost(username: string): Promise<PublicHost | null> {
  if (isFirebaseConfigured) {
    const j = await fbBooking<{ host: Profile | null; events?: DbEventType[]; availability?: { weekly: WeeklyHours; timezone: string; days_off: string[]; special?: Record<string, Span[]> } | null }>(null, `?host=${encodeURIComponent(username.toLowerCase())}`);
    const p = j.host;
    if (!p) return null;
    return { id: p.id, name: p.full_name ?? p.username ?? username, avatar: p.avatar_url ?? null, headline: p.headline ?? null, bio: p.bio ?? null, languages: p.languages ?? null, website: p.website ?? null, username: p.username ?? username, timezone: j.availability?.timezone ?? p.timezone ?? "Africa/Lagos", events: (j.events ?? []).map(fromDbEvent), weekly: j.availability?.weekly ?? defaultWeekly, daysOff: j.availability?.days_off ?? [], special: j.availability?.special ?? {}, live: true };
  }
  const supabase = getSupabase();
  if (supabase) {
    const { data } = await supabase.rpc("public_profile", { name: username });
    const p = (data as Profile[] | null)?.[0];
    if (p) {
      const [{ data: ev }, { data: av }] = await Promise.all([
        supabase.from("event_types").select("*").eq("owner_id", p.id).eq("is_active", true).order("created_at"),
        supabase.from("availability").select("*").eq("owner_id", p.id).maybeSingle(),
      ]);
      return {
        id: p.id,
        name: p.full_name ?? p.username ?? username,
        avatar: p.avatar_url ?? null,
        headline: p.headline ?? null,
        bio: p.bio ?? null,
        languages: p.languages ?? null,
        website: p.website ?? null,
        username: p.username ?? username,
        timezone: av?.timezone ?? p.timezone ?? "Africa/Lagos",
        events: ((ev as DbEventType[]) ?? []).map(fromDbEvent),
        weekly: (av?.weekly as WeeklyHours) ?? defaultWeekly,
        daysOff: ((av as { days_off?: string[] } | null)?.days_off) ?? [],
        live: true,
      };
    }
    return null;
  }
  // Preview mode (no database): a sample host so the visitor's pages can be seen.
  const ev = (id: string, slug: string, title: string, duration: number, price: number, settings: Record<string, unknown> = {}): EventTypeRow => ({ id, slug, title, duration, location: "Zora call", kind: "one_on_one", price, currency: "GBP", active: true, description: "A first chat to see how I can help.", settings });
  return {
    id: null, name: "Joshua Adeyemi", username, timezone: "Europe/London", live: false, headline: "Product designer", weekly: defaultWeekly, daysOff: [],
    events: [ev("p1", "intro", "Intro call", 30, 0), ev("p2", "consult", "Design consultation", 60, 5000, { approval: true, refund: "Up to 24 hours before", questions: [{ text: "What would you like to talk about?", kind: "long", required: true }] })],
  };
}

export async function loadBusy(hostId: string | null, from: Date, to: Date, typeId?: string): Promise<{ start: number; end: number }[]> {
  const supabase = getSupabase();
  if ((!supabase && !isFirebaseConfigured) || !hostId) return [];
  // Server route adds the host's own calendar (Google/Outlook/iPhone) busy times.
  try {
    const res = await fetch(`/api/busy?host=${hostId}&from=${from.toISOString()}&to=${to.toISOString()}${typeId ? `&type=${typeId}` : ""}`);
    const j = (await res.json()) as { busy?: { start: number; end: number }[]; calendar?: string };
    if (res.ok && j.busy && j.calendar !== "not_configured") return j.busy;
  } catch {}
  if (!supabase) return [];
  const { data } = await supabase.rpc("busy_slots", { host: hostId, from_ts: from.toISOString(), to_ts: to.toISOString() });
  return ((data as { start_at: string; end_at: string }[]) ?? []).map((b) => ({ start: Date.parse(b.start_at), end: Date.parse(b.end_at) }));
}

const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Open slots for one calendar day. Times are interpreted in the host's timezone
 * (the app uses Africa/Lagos, UTC+1, by default; other offsets come from Intl).
 */
export function slotsForDay(date: Date, weekly: WeeklyHours, duration: number, busy: { start: number; end: number }[], hostTz: string, daysOff: string[] = [], rules: { bufferBefore?: number; bufferAfter?: number; minNoticeHours?: number; windowDays?: number | null; special?: Record<string, Span[]> } = {}): Date[] {
  const before = (rules.bufferBefore ?? 0) * 60000;
  const after = (rules.bufferAfter ?? 0) * 60000;
  const lead = Math.max(60, (rules.minNoticeHours ?? 0) * 60) * 60000;
  const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  if (rules.windowDays && +date > Date.now() + rules.windowDays * 864e5) return [];
  const ranges = hoursOn(ymd, dayNames[date.getDay()], { weekly, daysOff, special: rules.special });
  const offsetMin = tzOffsetMinutes(hostTz, date);
  const out: Date[] = [];
  const now = Date.now();
  for (const r of ranges) {
    const [fh, fm] = r.from.split(":").map(Number);
    const [th, tm] = r.to.split(":").map(Number);
    for (let m = fh * 60 + fm; m + duration <= th * 60 + tm; m += 30) {
      const utc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, m) - offsetMin * 60000;
      const end = utc + duration * 60000;
      if (utc < now + lead) continue;
      // Leave the breathing room the host asked for around what's already booked.
      if (busy.some((b) => utc - before < b.end && end + after > b.start)) continue;
      out.push(new Date(utc));
    }
  }
  return out;
}

function tzOffsetMinutes(tz: string, at: Date) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at);
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+1";
    const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!m) return 0;
    return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
  } catch {
    return 60;
  }
}

export async function createBooking(input: { eventTypeId: string; start: Date; name: string; email: string; phone?: string; answers?: Record<string, string | boolean>; method?: string; live: boolean }) {
  if (isFirebaseConfigured && input.live) {
    const { id, room } = await fbBooking<{ id: string; room: string }>({ action: "book", eventTypeId: input.eventTypeId, start: input.start.toISOString(), name: input.name, email: input.email, phone: input.phone, answers: input.answers, method: input.method });
    return { id, room, live: true };
  }
  const supabase = getSupabase();
  if (!input.live || !supabase) throw new Error("Booking isn’t available right now.");
  const { data, error } = await supabase.rpc("create_booking", {
    p_event_type: input.eventTypeId,
    p_start: input.start.toISOString(),
    p_name: input.name,
    p_email: input.email,
    p_phone: input.phone ?? null,
    p_answers: input.answers ?? {},
    p_method: input.method ?? null,
  });
  if (error) throw new Error(error.message);
  return { id: data as string, room: data as string, live: true };
}

/** Invitee cancels their own booking (needs the email they booked with). */
export async function cancelBooking(id: string, email: string) {
  if (isFirebaseConfigured) return void (await fbBooking({ action: "cancel", id, email }));
  const supabase = getSupabase();
  if (!supabase) throw new Error("Not connected");
  const { error } = await supabase.rpc("cancel_booking", { p_id: id, p_email: email });
  if (error) throw new Error(error.message);
}
