import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { hashCode } from "@/lib/server/auth-code";
import { z } from "zod";
import { adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { emailConfigured, sendEmail } from "@/lib/server/notify";
import { clientIp, rateLimit } from "@/lib/server/security";

/** Flow 10 step 2: send a 6-digit code. Never says whether the address has an account. */
const body = z.object({ email: z.email() });

export async function POST(request: Request) {
  if (!isFirebaseAdminConfigured) return NextResponse.json({ error: "Sign-in isn’t set up yet (Firebase service account missing)." }, { status: 503 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  const email = parsed.data.email.trim().toLowerCase();
  // Sending is limited per address and per device.
  const a = rateLimit(`code:${email}`, 5, 15 * 60_000);
  const b = rateLimit(`code-ip:${clientIp(request)}`, 15, 15 * 60_000);
  if (!a.ok || !b.ok) return NextResponse.json({ error: "Too many codes asked for. Wait a minute, then try again." }, { status: 429 });
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // A new code replaces the old one. 10 minutes, five tries.
  try {
    const ref = adminDb().collection("auth_codes").doc(email);
    // Counted in the database too, so the limit holds across all the servers.
    const ok = await adminDb().runTransaction(async (tx) => {
      const now = Date.now();
      const sent = (((await tx.get(ref)).data()?.sent as number[] | undefined) ?? []).filter((t) => t > now - 15 * 60_000);
      if (sent.length >= 5) return false;
      tx.set(ref, { hash: hashCode(email, code), expires: now + 10 * 60_000, tries: 0, sent: [...sent, now] });
      return true;
    });
    if (!ok) return NextResponse.json({ error: "Too many codes asked for. Wait 15 minutes, then try again." }, { status: 429 });
  } catch (e) {
    const m = (e as Error).message ?? "";
    console.error("auth/code: Firestore", m);
    const why = /NOT_FOUND|does not exist/i.test(m) ? "the Firestore database isn’t created yet" : /PERMISSION|credential|private key|DECODER|invalid_grant/i.test(m) ? "the Firebase server key in Vercel is wrong" : "the database didn’t answer";
    return NextResponse.json({ error: `Couldn’t send the code: ${why}.` }, { status: 503 });
  }
  const showCode = process.env.NODE_ENV !== "production" || process.env.AUTH_SHOW_CODE === "1";
  if (!emailConfigured()) {
    // No email sender yet: only outside production, hand the code back so sign-in can be tested.
    if (showCode) return NextResponse.json({ ok: true, devCode: code });
    return NextResponse.json({ error: "Email isn’t set up yet, so codes can’t be sent." }, { status: 503 });
  }
  const r = await sendEmail(email, `${code} is your Zora code`, `Your Zora code is ${code}\n\nIt works for 10 minutes. If you didn’t ask for it, ignore this email.`);
  if (!r.ok) {
    console.error("auth/code: email", r.error);
    // While testing, a broken email sender shouldn't lock people out: show the code instead.
    if (showCode) return NextResponse.json({ ok: true, devCode: code });
    return NextResponse.json({ error: "Couldn’t email the code. Check the email settings (SMTP or Resend) in Vercel." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
