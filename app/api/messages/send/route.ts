import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/server/auth";
import { appUrl, formatWhen, sendEmail, sendSms } from "@/lib/server/notify";
import { rateLimit } from "@/lib/server/security";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { adminDb } from "@/lib/firebase/admin";
import { fbHost } from "@/lib/server/fb-host";

const body = z.object({
  audience: z.enum(["all", "upcoming", "past"]),
  channels: z.array(z.enum(["email", "sms", "whatsapp"])).min(1),
  subject: z.string().max(120).optional(),
  body: z.string().min(2).max(1000),
});

/** Sends a broadcast to the signed-in host's invitees and logs it. */
export async function POST(request: Request) {
  const fb = isFirebaseConfigured ? await fbHost(request) : null;
  const { supabase, user: sbUser } = isFirebaseConfigured ? { supabase: null, user: null } : await currentUser();
  const user = fb ? { id: fb.owner } : sbUser;
  if ((!supabase && !fb) || !user) return NextResponse.json({ error: { code: "unauthorized", message: "Log in to send messages" } }, { status: 401 });
  if (fb?.role === "helper") return NextResponse.json({ error: { code: "forbidden", message: "Helpers can see bookings but not message people." } }, { status: 403 });
  const rl = rateLimit(`broadcast:${user.id}`, 5, 60 * 60_000);
  if (!rl.ok) return NextResponse.json({ error: { code: "rate_limited", message: `You’ve sent a lot of messages. Try again in ${Math.ceil(rl.retryAfter / 60)} min.` } }, { status: 429 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { code: "invalid", message: "Check the message", details: parsed.error.issues } }, { status: 400 });
  const v = parsed.data;

  type Row = { id?: string; room?: string; invitee_name: string; invitee_email: string; invitee_phone: string | null; start_at: string };
  let fbRows: Row[] | null = null;
  if (fb) {
    const at = new Date().toISOString();
    fbRows = (await adminDb().collection("bookings").where("host_id", "==", user.id).get()).docs
      .map((d) => d.data() as Row & { status: string })
      .filter((r) => ["confirmed", "completed", "pending_approval"].includes(r.status) && (v.audience === "all" || (v.audience === "upcoming" ? r.start_at >= at : r.start_at < at)));
  }
  let sbRows: Row[] | null = null;
  let sbError: { message: string } | null = null;
  if (supabase) {
    let q = supabase.from("bookings").select("id, invitee_name, invitee_email, invitee_phone, start_at").eq("host_id", user.id).in("status", ["confirmed", "completed", "pending_approval"]);
    const nowIso = new Date().toISOString();
    if (v.audience === "upcoming") q = q.gte("start_at", nowIso);
    if (v.audience === "past") q = q.lt("start_at", nowIso);
    const r = await q.limit(1000);
    sbRows = r.data as Row[] | null;
    sbError = r.error;
  }
  const rows = fbRows ?? sbRows;
  const error = sbError;
  if (error) return NextResponse.json({ error: { code: "db", message: error.message } }, { status: 500 });

  // One message per person, even if they booked several times.
  // Their time and link are for the booking coming up next, or the last one if none is.
  const people = new Map<string, Row>();
  const nowAt = Date.now();
  const better = (a: Row, b: Row) => {
    const [x, y] = [Date.parse(a.start_at), Date.parse(b.start_at)];
    return x >= nowAt && y >= nowAt ? x < y : x > y;
  };
  for (const r of rows ?? []) {
    const had = people.get(r.invitee_email.toLowerCase());
    if (!had || better(r, had)) people.set(r.invitee_email.toLowerCase(), r);
  }
  const tz = fb ? ((await adminDb().collection("availability").doc(user.id).get()).data()?.timezone as string | undefined) : undefined;

  let delivered = 0;
  const skipped = new Set<string>();
  for (const p of people.values()) {
    const fill = (t: string) => t.replaceAll("{{invitee_name}}", p.invitee_name.split(" ")[0]).replaceAll("{{start_time}}", formatWhen(p.start_at, tz)).replaceAll("{{join_link}}", p.id ? `${appUrl()}/room/${p.room ?? p.id}` : appUrl());
    const text = fill(v.body);
    const results = await Promise.all([
      v.channels.includes("email") ? sendEmail(p.invitee_email, v.subject ? fill(v.subject) : text.split("\n")[0].slice(0, 80), text) : null,
      v.channels.includes("sms") && p.invitee_phone ? sendSms(p.invitee_phone, text, "sms") : null,
      v.channels.includes("whatsapp") && p.invitee_phone ? sendSms(p.invitee_phone, text, "whatsapp") : null,
    ]);
    results.forEach((r) => r?.skipped && skipped.add(r.channel));
    if (results.some((r) => r?.ok)) delivered++;
  }

  if (fb) {
    const ref = adminDb().collection("messages_sent").doc();
    await ref.set({ id: ref.id, host_id: user.id, channels: v.channels, subject: v.subject ?? null, body: v.body, recipients: people.size, delivered, created_at: new Date().toISOString() });
  } else await supabase!.from("messages_sent").insert({ host_id: user.id, channels: v.channels, subject: v.subject, body: v.body, recipients: people.size, delivered });
  return NextResponse.json({ recipients: people.size, delivered, skippedChannels: [...skipped] });
}
