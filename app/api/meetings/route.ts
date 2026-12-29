import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { fbCaller } from "@/lib/server/fb-notify";

export const dynamic = "force-dynamic";
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
type Doc = FirebaseFirestore.DocumentData;
/** Only the host or a co-host can bring someone in; an invite anyone else wrote opens nothing. */
const realInvite = (m: Doc | undefined, i: Doc) => !!m && (i.owner_id === m.host_id || ((m.cohosts as string[] | undefined) ?? []).includes(i.owner_id));

/** The meetings I'm invited to, and everyone else invited to them. */
export async function GET(request: Request) {
  if (!isFirebaseAdminConfigured) return fail("not_configured", 503);
  const me = await fbCaller(request);
  if (!me) return fail("Log in again.", 401);
  if (!me.email) return NextResponse.json({ meetings: [], invites: [] });
  const db = adminDb();
  const mine = (await db.collection("meeting_invites").where("email", "==", me.email).get()).docs.map((d) => d.data());
  const rooms = [...new Set(mine.map((i) => String(i.room)))];
  const meetings = rooms.length ? (await db.getAll(...rooms.map((r) => db.collection("meetings").doc(r)))).map((s) => s.data()).filter((m): m is Doc => !!m && mine.some((i) => i.room === m.room && realInvite(m, i))) : [];
  const ok = meetings.map((m) => m.room as string);
  const invites: Doc[] = [];
  for (let i = 0; i < ok.length; i += 30) invites.push(...(await db.collection("meeting_invites").where("room", "in", ok.slice(i, i + 30)).get()).docs.map((d) => d.data()));
  return NextResponse.json({ meetings, invites }, { headers: { "Cache-Control": "no-store" } });
}

const recap = z.object({
  room: z.string().regex(/^[a-zA-Z0-9_-]{3,80}$/),
  decisions: z.array(z.string().max(500)).max(100).optional(),
  agenda: z.array(z.looseObject({ title: z.string().max(300) })).max(100).optional(),
});

/** Someone invited fixes the recap: the decisions and which topics were covered, nothing else. */
export async function POST(request: Request) {
  if (!isFirebaseAdminConfigured) return fail("not_configured", 503);
  const me = await fbCaller(request);
  if (!me) return fail("Log in again.", 401);
  const parsed = recap.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Bad request");
  const { room, ...patch } = parsed.data;
  const db = adminDb();
  const ref = db.collection("meetings").doc(room);
  const m = (await ref.get()).data();
  const mayEdit =
    !!m &&
    (m.host_id === me.uid ||
      ((m.cohosts as string[] | undefined) ?? []).includes(me.uid) ||
      (!!me.email && (await db.collection("meeting_invites").where("room", "==", room).get()).docs.some((d) => d.data().email === me.email && realInvite(m, d.data()))));
  if (!mayEdit) return fail("Only people in this meeting can change its recap.", 403);
  if (Object.keys(patch).length) await ref.update(patch);
  return NextResponse.json({ ok: true });
}
