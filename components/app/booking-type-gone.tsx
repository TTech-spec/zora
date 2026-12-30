import Link from "next/link";

/** A link to a booking type that was deleted, or was never yours. */
export function TypeGone() {
  return (
    <div className="mx-auto flex max-w-[430px] flex-col items-center gap-2 py-16 text-center lg:mx-0">
      <p className="text-[17px] font-semibold">This booking type isn’t here</p>
      <p className="text-[15px] text-[#6f6b80]">It may have been deleted.</p>
      <Link href="/booking" className="mt-2 grid h-11 place-items-center rounded-full bg-[#5b5cf0] px-6 text-[15px] font-semibold text-white">Back to Booking</Link>
    </div>
  );
}
