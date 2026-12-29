import { NextResponse } from "next/server";
import { z } from "zod";
import { adminAuth, adminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { hashCode } from "@/lib/server/auth-code";

/** Flow 10 step 3: check the code. A known address signs in; a new one gets an account. */
const body = z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/) });

export async function POST(request: Request) {
  if (!isFirebaseAdminConfigured) return NextResponse.json({ error: "Sign-in isn’t set up yet." }, { status: 503 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That code isn’t right." }, { status: 400 });
  const email = parsed.data.email.trim().toLowerCase();
  const ref = adminDb().collection("auth_codes").doc(email);
  // Read and counted in one step, so many guesses sent at once still count as many.
  const got = await adminDb().runTransaction(async (tx) => {
    const row = (await tx.get(ref)).data() as { hash?: string; expires: number; tries: number } | undefined;
    if (!row?.hash || row.expires < Date.now() || row.tries >= 5) return { state: "gone" as const };
    if (row.hash !== hashCode(email, parsed.data.code)) {
      tx.update(ref, { tries: row.tries + 1 });
      return { state: "wrong" as const, used: row.tries + 1 >= 5 };
    }
    tx.update(ref, { hash: null }); // works once
    return { state: "right" as const };
  });
  if (got.state === "gone") return NextResponse.json({ error: "That code has run out. Ask for a new one.", used: true }, { status: 400 });
  if (got.state === "wrong") return NextResponse.json({ error: "That code isn’t right.", used: got.used }, { status: 400 });
  const auth = adminAuth();
  let user = await auth.getUserByEmail(email).catch(() => null);
  if (user && !user.emailVerified) {
    // Someone made this account without proving the address, so it isn't theirs to keep. Start clean.
    await auth.deleteUser(user.uid);
    user = null;
  }
  user ??= await auth.createUser({ email, emailVerified: true });
  const profile = await adminDb().collection("profiles").doc(user.uid).get();
  const token = await auth.createCustomToken(user.uid);
  return NextResponse.json({ token, isNew: !profile.exists || !profile.data()?.full_name });
}
