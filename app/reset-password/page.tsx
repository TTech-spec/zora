"use client";
import { FriendlyFace } from "@/components/ui/friendly-face";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { confirmPasswordReset, signInWithEmailAndPassword, verifyPasswordResetCode } from "firebase/auth";
import { fbAuth, startServerSession } from "@/lib/firebase/client";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { authProblem } from "@/lib/firebase/auth-problem";
import { getSupabase } from "@/lib/supabase/client";
import { AuthScene, FieldBox, PrimaryButton } from "@/components/auth/auth-scene";

const schema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords don’t match" });

export default function ResetPasswordPage() {
  const router = useRouter();
  const [state, setState] = React.useState<"checking" | "ready" | "expired">("checking");
  const { register, handleSubmit, formState } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), mode: "onTouched" });

  const link = React.useRef({ code: "", email: "" });
  // Firebase: the link carries a one-time code. (Supabase: it signs the person in for this one step.)
  React.useEffect(() => {
    if (isFirebaseConfigured) {
      const code = new URLSearchParams(window.location.search).get("oobCode");
      if (!code) return setState("expired");
      verifyPasswordResetCode(fbAuth()!, code).then(
        (email) => ((link.current = { code, email }), setState("ready")),
        (e) => {
          if (/network/.test((e as { code?: string }).code ?? "")) toast.error("Couldn’t check your link", { description: authProblem(e) });
          setState("expired");
        }
      );
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return setState("expired");
    supabase.auth.getUser().then(({ data }) => setState(data.user ? "ready" : "expired"));
  }, []);

  return (
    <AuthScene scene="gold" pill={{ href: "/start", label: "Log in", prompt: "Changed your mind?" }} photoLabel="PHOTO: coach on a call, golden hour" panelTitle="Almost back in" panelText="Choose a new password you’ll remember.">
      {state === "checking" && (
        <p className="flex items-center justify-center gap-2 py-10 text-[#67637b]">
          <Loader2 className="size-5 animate-spin" /> Checking your link…
        </p>
      )}
      {state === "expired" && (
        <div className="flex flex-col items-center gap-3 text-center">
          <FriendlyFace size={56} />
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">This link has expired</h1>
          <p className="text-[15px] text-[#67637b]">Reset links work once and only for a short time. Ask for a new one.</p>
          <Link href="/forgot-password" className="mt-2 w-full rounded-full bg-[#1f1d2b] py-4 text-center text-[17px] font-bold text-[#f5f3fa]">
            Send a new link
          </Link>
        </div>
      )}
      {state === "ready" && (
        <>
          <div className="mb-5 text-center lg:mb-7">
            <h1 className="text-[30px] font-bold tracking-[-0.02em] lg:text-[36px]">Set a new password</h1>
            <p className="mt-1 text-sm text-[#67637b]">At least 8 characters.</p>
          </div>
          <form
            noValidate
            className="grid gap-3 lg:gap-4"
            onSubmit={handleSubmit(async (v) => {
              if (isFirebaseConfigured) {
                const { code, email } = link.current;
                try {
                  await confirmPasswordReset(fbAuth()!, code, v.password);
                } catch (e) {
                  return void toast.error("Couldn’t change your password", { description: authProblem(e) });
                }
                try {
                  await signInWithEmailAndPassword(fbAuth()!, email, v.password);
                  await startServerSession();
                } catch {
                  toast.success("Password changed", { description: "Now log in with it." });
                  return router.replace("/start");
                }
                toast.success("Password changed", { description: "You’re logged in." });
                return router.replace("/dashboard");
              }
              const { error } = await getSupabase()!.auth.updateUser({ password: v.password });
              if (error) return void toast.error(/different|same/i.test(error.message) ? "Pick a password you haven’t used before." : error.message);
              toast.success("Password changed", { description: "You’re logged in." });
              router.push("/dashboard");
            })}
          >
            <FieldBox label="New password" type="password" autoComplete="new-password" error={formState.errors.password?.message} {...register("password")} />
            <FieldBox label="Type it again" type="password" autoComplete="new-password" error={formState.errors.confirm?.message} {...register("confirm")} />
            <PrimaryButton type="submit" loading={formState.isSubmitting}>
              Save new password
            </PrimaryButton>
          </form>
        </>
      )}
    </AuthScene>
  );
}
