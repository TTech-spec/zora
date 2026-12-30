"use client";
import { useParams } from "next/navigation";
import { useBack } from "@/lib/nav";
import { LoadFailed, PageLoader } from "@/components/app/loader";
import { TypeGone } from "@/components/app/booking-type-gone";
import { ZIcon } from "@/components/app/zora";
import { GROUPS, GroupScreen, useTypeEditor, type Group } from "@/components/app/booking-type-settings";

/** A booking type's group screen (Details, Availability, Booking questions, Reminders). Saves as you go. */
export default function TypeGroupPage() {
  const { id, group } = useParams<{ id: string; group: Group }>();
  const back = useBack(`/booking/types/${id}`);
  const { t, s, set, loading, failed, retry } = useTypeEditor(id);
  if (loading && !t) return <PageLoader />;
  if (failed) return <LoadFailed what="this booking type" onRetry={retry} />;
  if (!t) return <TypeGone />;
  return (
    <div className="mx-auto w-full max-w-[430px] pb-10 lg:mx-0 lg:max-w-2xl">
      <button onClick={back} aria-label="Back" className="glass grid size-11 place-items-center rounded-full"><ZIcon name="back" /></button>
      <p className="mt-5 text-[13px] text-[#6f6b80]">{t.title}</p>
      <h1 className="mb-4 text-[26px] leading-[32px] font-bold tracking-[-0.6px]">{GROUPS[group] ?? "Settings"}</h1>
      {GROUPS[group] && <GroupScreen group={group} s={s} set={set} />}
    </div>
  );
}
