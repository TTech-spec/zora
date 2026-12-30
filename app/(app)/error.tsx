"use client";
/** A screen crashed: the tab bar stays, so you can try again or just go somewhere else. */
export default function ScreenError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-[430px] flex-col items-center gap-2 py-16 text-center lg:mx-0">
      <p className="text-[17px] font-semibold">This screen hit a problem</p>
      <p className="text-[15px] text-[#6f6b80]">Try again. If it keeps happening, open another tab and come back.</p>
      <button onClick={reset} className="mt-2 h-11 rounded-full bg-[#5b5cf0] px-6 text-[15px] font-semibold text-white">Try again</button>
    </div>
  );
}
