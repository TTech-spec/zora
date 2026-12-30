"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

/*
 * What a screen shows while it is being read. Each one waits a moment before it appears (see .loader-in),
 * so something that arrives straight away never flashes a grey screen first.
 */

/** A whole screen inside the app. */
export function PageLoader({ className }: { className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className={cn("loader-in mx-auto w-full max-w-[430px] lg:mx-0 lg:max-w-2xl", className)}>
      <div className="animate-pulse space-y-4 pt-2">
        <div className="h-8 w-40 rounded-full bg-black/[0.06]" />
        <div className="h-28 rounded-3xl bg-black/[0.05]" />
        <div className="h-16 rounded-3xl bg-black/[0.04]" />
        <div className="h-16 rounded-3xl bg-black/[0.04]" />
        <div className="h-16 rounded-3xl bg-black/[0.03]" />
      </div>
    </div>
  );
}

/** A list inside a screen that already has its title. */
export function RowsLoader({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className={cn("loader-in", className)}>
      <div className="animate-pulse">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex min-h-[64px] items-center gap-3">
            <span className="size-10 shrink-0 rounded-full bg-black/[0.06]" />
            <span className="flex-1 space-y-2">
              <span className="block h-3.5 w-1/2 rounded-full bg-black/[0.06]" />
              <span className="block h-3 w-1/3 rounded-full bg-black/[0.04]" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A page outside the app (a booking link, a call, a team invite). */
export function FullLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="loader-in grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-3">
        <span className="size-8 animate-spin rounded-full border-[3px] border-[#5b5cf0]/20 border-t-[#5b5cf0]" />
        <span className="text-[15px] text-[#6f6b80]">{label}</span>
      </div>
    </div>
  );
}

/** Reading failed (usually no connection). Never shown as "you have nothing". */
export function LoadFailed({ what, onRetry, className }: { what: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("mx-auto flex max-w-[430px] flex-col items-center gap-2 py-16 text-center lg:mx-0", className)}>
      <p className="text-[17px] font-semibold">Couldn’t load {what}</p>
      <p className="text-[15px] text-[#6f6b80]">Check your connection and try again.</p>
      <button onClick={onRetry} className="mt-2 h-11 rounded-full bg-[#5b5cf0] px-6 text-[15px] font-semibold text-white">Try again</button>
    </div>
  );
}
