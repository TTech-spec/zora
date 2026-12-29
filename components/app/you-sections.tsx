"use client";
import * as React from "react";
import Link from "next/link";
import { CalendarDays, Landmark, Plus } from "lucide-react";
import { toast } from "sonner";
import { useZora } from "@/lib/zora";
import { fbApi } from "@/lib/firebase/api";
import { currentFbUser } from "@/lib/firebase/client";
import { Switch } from "@/components/ui/switch";
import { PersonAvatar } from "@/components/app/zora";
import { cardCls } from "@/components/app/contact-card";

const row = "flex min-h-[56px] w-full items-center gap-3 border-b border-[#eceaf2] px-4 text-left last:border-0";

/** A set of switches saved on this device as they change (until the server settings exist). */
export function useLocalFlags<T extends Record<string, boolean>>(key: string, init: T): [T, (k: keyof T, v: boolean) => void] {
  const [v, setV] = React.useState<T>(init);
  React.useEffect(() => { try { const s = localStorage.getItem(key); if (s) setV({ ...init, ...JSON.parse(s) }); } catch {} }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, (k, on) => setV((o) => { const n = { ...o, [k]: on }; try { localStorage.setItem(key, JSON.stringify(n)); } catch {} return n; })];
}

function SwitchRow({ label, sub, on, set }: { label: string; sub?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className={`${row} py-3`}>
      <span className="flex-1"><span className="block text-[15px]">{label}</span>{sub && <span className="block text-[13px] text-[#6f6b80]">{sub}</span>}</span>
      <Switch checked={on} onCheckedChange={set} />
    </label>
  );
}

/** Flow 9 step 5: the five things Zora tells you about outside the app. */
export function NotificationSettings() {
  const [f, set] = useLocalFlags("zora:notify", { meet: true, replies: true, booked: true, recap: true, items: true });
  return (
    <>
      <div className={`${cardCls} overflow-hidden`}>
        <SwitchRow label="Someone wants to meet" sub="Invites, requests, reminders to reply" on={f.meet} set={(v) => set("meet", v)} />
        <SwitchRow label="Replies and changes" sub="Accepted, declined, moved, cancelled" on={f.replies} set={(v) => set("replies", v)} />
        <SwitchRow label="Someone books you" on={f.booked} set={(v) => set("booked", v)} />
        <SwitchRow label="Recap is ready" on={f.recap} set={(v) => set("recap", v)} />
        <SwitchRow label="Items due" sub="At 9:00 on the day one of yours is due" on={f.items} set={(v) => set("items", v)} />
      </div>
      <p className="mt-3 px-1 text-[13px] text-[#6f6b80]">Each switch covers the notification and the email that stands in for it. Turning one off never hides the thing in the app.</p>
    </>
  );
}

/** Flow 9 step 6: what each new meeting you host starts with. */
export function RecordingSettings() {
  const [f, set] = useLocalFlags("zora:recording", { transcript: true, recap: true, video: false });
  return (
    <>
      <div className={`${cardCls} overflow-hidden`}>
        <SwitchRow label="Transcript" on={f.transcript} set={(v) => set("transcript", v)} />
        <SwitchRow label="Recap" on={f.recap} set={(v) => set("recap", v)} />
        <SwitchRow label="Video recording" on={f.video} set={(v) => set("video", v)} />
      </div>
      <p className="mt-3 px-1 text-[13px] text-[#6f6b80]">Copied into each meeting when it’s made. Changing these doesn’t change meetings already made.</p>
    </>
  );
}

/** Flow 9 step 7: connect your own calendar, so busy times can't be booked. */
export function CalendarSettings() {
  type State = { connected: boolean; site: string | null; busyNext14Days?: number };
  const [cal, setCal] = React.useState<State | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [url, setUrl] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    setFailed(false);
    currentFbUser().then(() => fbApi<State>("/api/calendar/connect")).then(setCal).catch(() => setFailed(true));
  }, []);
  React.useEffect(load, [load]);
  async function save(next: string | null) {
    setBusy(true);
    setError("");
    try {
      const r = await fbApi<State>("/api/calendar/connect", { url: next });
      setCal(r);
      setUrl("");
      toast.success(r.connected ? "Calendar connected" : "Calendar disconnected");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  if (failed) return <button onClick={load} className={`${cardCls} ${row} text-[#5b5cf0]`}>Couldn’t load your calendar. Tap to try again.</button>;
  if (!cal) return <div className={`${cardCls} h-[56px] animate-pulse`} aria-label="Loading" />;
  if (cal.connected)
    return (
      <>
        <div className={`${cardCls} overflow-hidden`}>
          <div className={row}>
            <CalendarDays className="size-5 text-[#4546d6]" />
            <span className="min-w-0 flex-1 py-3"><span className="block text-[15px] font-semibold">Connected</span><span className="block truncate text-[13px] text-[#6f6b80]">{cal.site}{cal.busyNext14Days !== undefined && ` · ${cal.busyNext14Days} busy ${cal.busyNext14Days === 1 ? "time" : "times"} in the next 2 weeks`}</span></span>
          </div>
          <button disabled={busy} onClick={() => save(null)} className={`${row} text-[15px] text-[#e5484d] disabled:opacity-50`}>{busy ? "Disconnecting…" : "Disconnect"}</button>
        </div>
        {error && <p role="alert" className="mt-3 px-1 text-[13px] text-[#e5484d]">{error}</p>}
        <p className="mt-3 px-1 text-[13px] text-[#6f6b80]">Times you’re busy there don’t show on your booking page. People never see what you’re doing. Changes can take a few minutes to show.</p>
      </>
    );
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (url.trim()) void save(url); }}>
      <div className={`${cardCls} p-4`}>
        <label htmlFor="ics" className="block text-[15px] font-semibold">Your calendar’s secret address</label>
        <input id="ics" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… .ics" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={!!error} aria-describedby={error ? "ics-err" : undefined} className="mt-2 h-12 w-full rounded-2xl border border-[#e3e0ec] bg-white px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-[#5b5cf0]" />
        {error && <p id="ics-err" role="alert" className="mt-2 text-[13px] text-[#e5484d]">{error}</p>}
        <button disabled={busy || !url.trim()} className="mt-3 h-12 w-full rounded-full bg-brand text-base font-semibold text-white disabled:opacity-50">{busy ? "Checking…" : "Connect calendar"}</button>
      </div>
      <p className="mt-3 px-1 text-[13px] text-[#6f6b80]"><b>Google:</b> on a computer, open Google Calendar → Settings → pick your calendar → Integrate calendar → copy “Secret address in iCal format”. <b>Outlook:</b> Settings → Shared calendars → Publish a calendar → copy the ICS link.</p>
    </form>
  );
}

/** Flow 9 step 8: where money from paid bookings goes. Only the last four digits show. */
export function PayoutSettings() {
  return (
    <>
      <div className={`${cardCls} overflow-hidden`}>
        <div className={row}><Landmark className="size-5 text-[#4546d6]" /><span className="flex-1 text-[15px]">Bank account</span><span className="text-[13px] text-[#a29eb0]">None yet</span></div>
        <button onClick={() => toast("Adding a bank account comes with the payment provider.")} className={`${row} text-[#5b5cf0]`}><Plus className="size-4" /> Add a bank account</button>
      </div>
      <h2 className="mt-6 mb-2 text-[13px] font-semibold text-[#6f6b80]">Payouts</h2>
      <p className="px-1 text-[15px] text-[#6f6b80]">No payouts yet. Money from paid bookings shows here once it’s paid out. The schedule depends on the payment provider.</p>
    </>
  );
}

/** Flow 9 step 9: the people you blocked. */
export function BlockedSettings() {
  const z = useZora();
  const [ids, setIds] = React.useState<string[]>([]);
  React.useEffect(() => { try { setIds(Object.keys(localStorage).filter((k) => k.startsWith("zora:blocked:")).map((k) => k.slice(13))); } catch {} }, []);
  const people = ids.map((id) => ({ id, name: z.contacts.find((c) => c.id === id)?.name ?? "Someone" }));
  const unblock = (id: string, name: string) => {
    try { localStorage.removeItem(`zora:blocked:${id}`); } catch {}
    setIds((l) => l.filter((x) => x !== id));
    toast(`${name} can reach you again`, { action: { label: "Undo", onClick: () => { try { localStorage.setItem(`zora:blocked:${id}`, "1"); } catch {} setIds((l) => [...l, id]); } } });
  };
  if (!people.length) return <p className="text-[15px] text-[#6f6b80]">You haven’t blocked anyone. You can block someone from their page in People.</p>;
  return (
    <div className={`${cardCls} overflow-hidden`}>
      {people.map((p) => (
        <div key={p.id} className={row}>
          <PersonAvatar name={p.name} size={32} />
          <Link href={`/people/${p.id}`} className="flex-1 text-[15px]">{p.name}</Link>
          <button onClick={() => unblock(p.id, p.name)} className="h-9 rounded-full bg-[#eeeefe] px-3 text-[13px] font-semibold text-[#4546d6]">Unblock</button>
        </div>
      ))}
    </div>
  );
}
