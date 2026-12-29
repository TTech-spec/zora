import "server-only";
import { TokenVerifier } from "livekit-server-sdk";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { currentUser } from "@/lib/server/auth";
import { fbCaller } from "@/lib/server/fb-notify";
import { liveKitConfig } from "@/lib/server/livekit";
import { clientIp } from "@/lib/server/security";

/**
 * Who is asking the AI, as a key for the rate limit, or null when they may not use it. AI costs money,
 * so it is only for people signed in or, with `inCall`, a guest the host let into a call (their call
 * pass comes in X-Zora-Call; it is good for the length of a long call).
 */
export async function aiCaller(request: Request, { inCall = false } = {}): Promise<string | null> {
  if (isFirebaseConfigured) {
    const me = await fbCaller(request);
    if (me) return me.uid;
  } else {
    const { user } = await currentUser();
    if (user) return user.id;
    if (!isSupabaseConfigured) return `demo:${clientIp(request)}`;
  }
  const pass = inCall ? request.headers.get("x-zora-call") : null;
  const { key, secret } = liveKitConfig();
  if (!pass || !key || !secret) return null;
  try {
    const t = await new TokenVerifier(key, secret).verify(pass, "12h");
    return t.video?.roomJoin && t.sub ? `call:${t.sub}` : null;
  } catch {
    return null;
  }
}
