"use client";
import * as React from "react";
import { Check, PhoneIncoming } from "lucide-react";
import { doc, setDoc } from "firebase/firestore";
import { toast } from "sonner";
import { fbDb } from "@/lib/firebase/client";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { resetSession, useSession } from "@/lib/data";
import { Sheet } from "@/components/app/meeting-views";

export const WHO_RINGS = ["People who invite me", "Nobody"];
const OLD = "zora:who-rings";

/** Flow 11: each person controls who can ring them. Saved on your profile, where the server checks it before ringing. */
export function useWhoRings() {
  const { profile } = useSession();
  const [value, setValue] = React.useState(WHO_RINGS[0]);
  const id = profile?.id;
  const saved = (profile as { who_rings?: string } | null)?.who_rings;
  const pick = React.useCallback(
    (v: string) => {
      setValue(v);
      if (!id || !isFirebaseConfigured) return;
      setDoc(doc(fbDb()!, "profiles", id), { who_rings: v }, { merge: true }).then(resetSession, (e: Error) => {
        setValue(saved ?? WHO_RINGS[0]);
        toast.error("Couldn’t save", { description: e.message });
      });
    },
    [id, saved]
  );
  React.useEffect(() => {
    if (!id) return;
    if (saved && WHO_RINGS.includes(saved)) return setValue(saved);
    // It used to stay on this phone, where it did nothing: move "Nobody" to the account once.
    try {
      const old = localStorage.getItem(OLD);
      localStorage.removeItem(OLD);
      if (old === "Nobody") pick(old);
    } catch {}
  }, [id, saved, pick]);
  return [value, pick] as const;
}

export function WhoRingsSetting() {
  const [value, choose] = useWhoRings();
  const [open, setOpen] = React.useState(false);
  const pick = (v: string) => (setOpen(false), choose(v));
  return (
    <>
      <div className="glass mt-5 rounded-[22px] px-4">
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 py-[14px] text-left">
          <span className="grid size-10 place-items-center rounded-[14px] bg-accent-soft text-accent-text"><PhoneIncoming className="size-[18px]" /></span>
          <span className="flex-1 text-[15px] font-medium">Who can ring me</span>
          <span className="text-[13px] text-accent-text">{value}</span>
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Who can ring me">
        <div className="mt-2 divide-y divide-line">
          {WHO_RINGS.map((o) => (
            <button key={o} type="button" onClick={() => pick(o)} className="flex w-full items-center gap-3 py-[14px] text-left text-[15px]">
              <span className="flex-1">{o}</span>
              {value === o && <Check className="size-[18px] text-brand" />}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
