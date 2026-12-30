"use client";
import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronRight, Copy, Link2, MoreHorizontal, Pencil, Share2, Ticket } from "lucide-react";
import { toast } from "sonner";
import { useBack } from "@/lib/nav";
import { createEventType, useSession } from "@/lib/data";
import { TYPE_COLOURS, typeColour } from "@/lib/booking-colour";
import { LoadFailed, PageLoader } from "@/components/app/loader";
import { TypeGone } from "@/components/app/booking-type-gone";
import Link from "next/link";
import { GROUPS, summary, typeValues, useTypeEditor, type Group } from "@/components/app/booking-type-settings";
import { Sheet } from "@/components/app/meeting-views";
import { cardCls } from "@/components/app/contact-card";
import { Switch } from "@/components/ui/switch";
import { ZIcon } from "@/components/app/zora";

/** Flow 8 step 12: a booking type's page. Changes save as they are made. */
export default function BookingTypePage() {
  const { id } = useParams<{ id: string }>();
  const back = useBack("/booking");
  const router = useRouter();
  const { t, s, edit, rows, loading, failed, retry, setActive, removeType } = useTypeEditor(id);
  const { profile } = useSession();
  const [removing, setRemoving] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [share, setShare] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  const [nameOpen, setNameOpen] = React.useState(false);
  const [editDesc, setEditDesc] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [origin, setOrigin] = React.useState("");
  React.useEffect(() => setOrigin(window.location.origin), []);
  if (loading && !t) return <PageLoader />;
  if (failed) return <LoadFailed what="this booking type" onRetry={retry} />;
  if (!t) return <TypeGone />;

  const c = typeColour(rows, t.id);
  const shown = t.settings?.hidden !== true;
  const url = `${origin}/book/${profile?.username ?? ""}/${t.slug}`;
  const copy = () => navigator.clipboard.writeText(url).then(() => toast("Link copied", { duration: 2000 }));
  const description = t.description ?? "";
  const groups = (Object.keys(GROUPS) as Group[]).map((g) => ({ g, label: GROUPS[g], value: summary(g, s) }));
  const row = "flex min-h-[56px] items-center gap-3 border-b border-[#eceaf2] px-4 last:border-0";

  async function duplicate() {
    if (!t || busy) return;
    setMenu(false);
    setBusy(true);
    try {
      let n = 2;
      while (rows.some((r) => r.slug === `${t.slug}-${n}`)) n++;
      const v = typeValues(s);
      const made = await createEventType({ ...v, title: `${t.title} copy`, slug: `${t.slug.slice(0, 55)}-${n}`, description: t.description || undefined, capacity: v.capacity ?? undefined, currency: t.currency, settings: { ...t.settings, ...v.settings } });
      toast.success("Copied");
      if (made.id) router.push(`/booking/types/${made.id}`);
    } catch (e) {
      toast.error("Couldn’t copy it", { description: (e as Error).message });
    }
    setBusy(false);
  }
  async function remove() {
    if (!t) return;
    setBusy(true);
    try {
      await removeType(t.id);
      toast.success("Deleted");
      router.replace("/booking");
    } catch (e) {
      toast.error("Couldn’t delete it", { description: (e as Error).message });
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[430px] lg:mx-0 lg:max-w-2xl">
      <div className="flex items-center justify-between">
        <button onClick={back} aria-label="Back" className="glass grid size-11 place-items-center rounded-full"><ZIcon name="back" /></button>
        <button onClick={() => setMenu(true)} aria-label="More" className="glass grid size-11 place-items-center rounded-full"><MoreHorizontal className="size-5" /></button>
      </div>
      <div className="mt-5 flex items-start gap-2">
        <Ticket className="mt-1.5 size-6 shrink-0" style={{ color: c }} />
        <h1 className="text-[26px] leading-[32px] font-bold tracking-[-0.6px]">{t.title}</h1>
      </div>

      <div className={`${cardCls} mt-4 overflow-hidden`}>
        <div className={row}>
          <Link2 className="size-5 text-[#4546d6]" />
          <button onClick={copy} className="min-w-0 flex-1 truncate text-left text-[15px]">{url.replace(/^https?:\/\//, "")}</button>
          <button onClick={() => setShare(true)} className="h-9 rounded-full bg-[#5b5cf0] px-4 text-[13px] font-semibold text-white">Share</button>
        </div>
        <label className={row}><span className="flex-1 text-[15px]">Accepting bookings</span><Switch checked={t.active} onCheckedChange={(v) => setActive(t.id, v).catch((e: Error) => toast.error(e.message))} /></label>
        <label className={row}><span className="flex-1 text-[15px]">Show on booking page</span><Switch checked={shown} onCheckedChange={(v) => edit({ settings: { hidden: !v } })} /></label>
      </div>

      <div className={`${cardCls} relative mt-3 p-4 pr-12`}>
        <p className="line-clamp-3 text-[15px] text-[#1f1d2b]">{description || <span className="text-[#a29eb0]">Add a description</span>}</p>
        <button onClick={() => { setDraft(description); setEditDesc(true); }} aria-label="Edit description" className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-[#6f6b80]"><Pencil className="size-4" /></button>
      </div>

      <div className={`${cardCls} mt-3 overflow-hidden`}>
        {groups.map((g) => (
          <Link key={g.label} href={`/booking/types/${t.id}/${g.g}`} className={`${row} py-2`}>
            <span className="flex-1"><span className="block text-[15px]">{g.label}</span><span className="block text-[13px] text-[#6f6b80]">{g.value}</span></span>
            <ChevronRight className="size-4 text-[#a29eb0]" />
          </Link>
        ))}
      </div>

      <Sheet open={share} onClose={() => setShare(false)} title="Share">
        <button onClick={() => { copy(); setShare(false); }} className="flex min-h-[56px] w-full items-center gap-3 border-b border-[#eceaf2] text-[15px]"><Copy className="size-5 text-[#4546d6]" /> Copy link</button>
        <button onClick={() => navigator.share?.({ url }).catch(() => {})} className="flex min-h-[56px] w-full items-center gap-3 border-b border-[#eceaf2] text-[15px]"><Share2 className="size-5 text-[#4546d6]" /> Send another way</button>
        <a href={url} target="_blank" rel="noreferrer" className="flex min-h-[56px] items-center gap-3 text-[15px]"><Link2 className="size-5 text-[#4546d6]" /> See the page</a>
      </Sheet>

      <Sheet open={menu} onClose={() => setMenu(false)}>
        <button onClick={() => { setMenu(false); setNameOpen(true); }} className="flex min-h-[56px] w-full items-center border-b border-[#eceaf2] text-[15px]">Name and colour</button>
        <button onClick={() => void duplicate()} className="flex min-h-[56px] w-full items-center border-b border-[#eceaf2] text-[15px]">Duplicate</button>
        <button onClick={() => { setMenu(false); setRemoving(true); }} className="flex min-h-[56px] w-full items-center text-[15px] text-[#e5484d]">Delete</button>
      </Sheet>

      <Sheet open={nameOpen} onClose={() => setNameOpen(false)} title="Name and colour">
        <input aria-label="Name" value={t.title} maxLength={120} onChange={(e) => edit({ title: e.target.value })} className="h-12 w-full rounded-[14px] border border-[#eceaf2] px-3 text-[15px]" />
        <div className="mt-4 grid grid-cols-9 gap-2">
          {TYPE_COLOURS.map((k) => (
            <button key={k} aria-label={k} onClick={() => edit({ settings: { colour: k } })} className="aspect-square rounded-full" style={{ background: k, boxShadow: k === c ? "0 0 0 2px #fff, 0 0 0 4px #18162e" : undefined }} />
          ))}
        </div>
        <p className="mt-3 text-[13px] text-[#6f6b80]">The colour marks its bookings everywhere else.</p>
      </Sheet>

      <Sheet open={editDesc} onClose={() => setEditDesc(false)} title="Description">
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} className="w-full rounded-[14px] border border-[#eceaf2] p-3 text-[15px]" />
        <button onClick={() => { edit({ description: draft.slice(0, 2000) }); setEditDesc(false); }} className="mt-3 h-12 w-full rounded-full bg-[#5b5cf0] text-[15px] font-semibold text-white">Done</button>
      </Sheet>

      <Sheet open={removing} onClose={() => setRemoving(false)} title={`Delete ${t.title}?`}>
        <p className="text-[15px] text-[#6f6b80]">Its link stops working. Bookings already made stay as they are.</p>
        <button disabled={busy} onClick={() => void remove()} className="mt-4 h-12 w-full rounded-full bg-[#e5484d] text-[15px] font-semibold text-white disabled:opacity-60">{busy ? "Deleting…" : "Delete"}</button>
        <button onClick={() => setRemoving(false)} className="mt-2 h-12 w-full text-[15px]">Keep it</button>
      </Sheet>
    </div>
  );
}
