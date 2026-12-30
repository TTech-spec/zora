import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/server/admin";
import { calendarBusy } from "@/lib/server/calendar";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { dayIsFull, DEFAULT_TZ, limitOf, localParts } from "@/lib/hours";

/** Busy times for a host's booking page: Zora bookings + their own calendar. Times only, never details. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const host = q.get("host") ?? "";
  const from = new Date(q.get("from") ?? "");
  const to = new Date(q.get("to") ?? "");
  if (!/^[0-9a-zA-Z-]{20,40}$/.test(host) || isNaN(+from) || isNaN(+to) || +to - +from > 121 * 864e5) return NextResponse.json({ busy: [] }, { status: 400 });
  if (isFirebaseConfigured) {
    if (!isFirebaseAdminConfigured) return NextResponse.json({ busy: [] });
    // ?type=<booking type>: also blocks days that reached their limit, and keeps group times open until the seats run out.
    const typeId = /^[0-9a-zA-Z-]{4,80}$/.test(q.get("type") ?? "") ? q.get("type")! : null;
    const db = adminDb();
    const [taken, link, avDoc, etDoc] = await Promise.all([
      db.collection("bookings").where("host_id", "==", host).get(),
      db.collection("calendar_links").doc(host).get(),
      db.collection("availability").doc(host).get(),
      typeId ? db.collection("event_types").doc(typeId).get() : null,
    ]);
    const et = etDoc?.data()?.owner_id === host ? etDoc?.data() : undefined;
    const booked = taken.docs.map((d) => d.data() as { status: string; start_at: string; end_at: string; event_type_id: string }).filter((b) => b.status !== "cancelled" && Date.parse(b.end_at) > +from - 864e5 && Date.parse(b.start_at) < +to);
    const seats = et?.kind === "group" ? Number(et.capacity) || 1 : 1;
    const hasSeats = (b: (typeof booked)[number]) => seats > 1 && b.event_type_id === typeId && booked.filter((x) => x.event_type_id === typeId && x.start_at === b.start_at).length < seats;
    const busy = booked.filter((b) => Date.parse(b.end_at) > +from && !hasSeats(b)).map((b) => ({ start: Date.parse(b.start_at), end: Date.parse(b.end_at) }));
    const all = limitOf(avDoc.data()?.daily_limit);
    const forType = limitOf((et?.settings as { dailyLimit?: unknown } | undefined)?.dailyLimit);
    if (all || forType) {
      const tz = (avDoc.data()?.timezone as string | undefined) || DEFAULT_TZ;
      const done = new Set<string>();
      for (const b of booked) {
        const at = localParts(new Date(b.start_at), tz);
        if (done.has(at.ymd) || !dayIsFull(at.ymd, tz, booked, typeId, all, forType)) continue;
        done.add(at.ymd);
        const midnight = Date.parse(b.start_at) - at.mins * 60000;
        busy.push({ start: midnight, end: midnight + 864e5 });
      }
    }
    let calendar = "none";
    const ics = link.data()?.url as string | undefined;
    if (ics) {
      try {
        busy.push(...(await calendarBusy(ics, from, to)));
        calendar = "ok";
      } catch {
        calendar = "error";
      }
    }
    return NextResponse.json({ busy, calendar }, { headers: { "Cache-Control": "no-store" } });
  }
  const admin = getAdmin();
  if (!admin) return NextResponse.json({ busy: [], calendar: "not_configured" });
  const [{ data: b }, { data: p }] = await Promise.all([
    admin.rpc("busy_slots", { host, from_ts: from.toISOString(), to_ts: to.toISOString() }),
    admin.from("profiles").select("calendar_ics_url").eq("id", host).maybeSingle(),
  ]);
  const busy = ((b as { start_at: string; end_at: string }[]) ?? []).map((x) => ({ start: Date.parse(x.start_at), end: Date.parse(x.end_at) }));
  let calendar = "none";
  const url = (p as { calendar_ics_url?: string | null } | null)?.calendar_ics_url;
  if (url) {
    try {
      busy.push(...(await calendarBusy(url, from, to)));
      calendar = "ok";
    } catch {
      calendar = "error"; // calendar unreachable: still show Zora bookings rather than failing the page
    }
  }
  return NextResponse.json({ busy, calendar }, { headers: { "Cache-Control": "no-store" } });
}
