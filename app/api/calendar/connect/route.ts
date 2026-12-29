import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { fbCaller } from "@/lib/server/fb-notify";
import { calendarBusy } from "@/lib/server/calendar";
import { rateLimit } from "@/lib/server/security";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

/**
 * The host's own calendar link. It opens their whole calendar, so it lives in `calendar_links`,
 * which only the server can read, and is never sent back to the browser.
 */
export async function GET(request: Request) {
  if (!isFirebaseAdminConfigured) return fail("not_configured", 503);
  const me = await fbCaller(request);
  if (!me) return fail("Log in again.", 401);
  const c = (await adminDb().collection("calendar_links").doc(me.uid).get()).data();
  return NextResponse.json({ connected: !!c, site: c ? new URL(c.url as string).hostname : null }, noStore);
}

/** Checks a calendar link works, then saves it for the signed-in host. {url: null} disconnects. */
export async function POST(request: Request) {
  if (!isFirebaseAdminConfigured) return fail("not_configured", 503);
  const me = await fbCaller(request);
  if (!me) return fail("Log in again.", 401);
  if (!rateLimit(`calendar:${me.uid}`, 10, 60_000).ok) return fail("Too many tries. Wait a minute.", 429);
  const parsed = z.object({ url: z.string().max(2000).nullable() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Paste the calendar’s address.");
  const ref = adminDb().collection("calendar_links").doc(me.uid);
  if (parsed.data.url === null) {
    await ref.delete();
    return NextResponse.json({ connected: false, site: null });
  }
  const url = parsed.data.url.trim().replace(/^webcal:\/\//i, "https://");
  if (!/^https:\/\/\S+$/i.test(url) || !URL.canParse(url)) return fail("Paste the full address. It starts with https:// (or webcal://).");
  let busyNext14Days = 0;
  try {
    busyNext14Days = (await calendarBusy(url, new Date(), new Date(Date.now() + 14 * 864e5))).length;
  } catch (e) {
    return fail(`We couldn’t read that calendar: ${(e as Error).message}. Use the “secret address in iCal format”, not the public link.`);
  }
  await ref.set({ user_id: me.uid, url, updated_at: new Date().toISOString() });
  return NextResponse.json({ connected: true, site: new URL(url).hostname, busyNext14Days });
}
