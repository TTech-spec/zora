/** What went wrong with an email-and-password step, in plain words. */
export function authProblem(e: unknown) {
  const code = (e as { code?: string }).code ?? "";
  if (/operation-not-allowed|password-login-disabled/.test(code)) return "Passwords aren’t turned on for Zora yet. Use Google for now.";
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(code)) return "That email and password don’t match.";
  if (/too-many-requests/.test(code)) return "Too many tries. Wait a few minutes, then try again.";
  if (/network/.test(code)) return "Check your connection and try again.";
  if (/weak-password|password-does-not-meet/.test(code)) return "Pick a longer, harder to guess password.";
  if (/user-disabled/.test(code)) return "This account has been turned off.";
  if (/expired-action-code|invalid-action-code/.test(code)) return "This link has expired. Ask for a new one.";
  if (/continue-uri|unauthorized-domain/.test(code)) return "This address isn’t allowed in Firebase yet.";
  return (e as Error).message || "Something went wrong. Try again.";
}
