/** Working hours, shared by the booking page and the server so both always agree. */
export type Span = { from: string; to: string };
export type WeeklyHours = Record<string, Span[]>;
export const DEFAULT_TZ = "Africa/Lagos";
const nine: Span[] = [{ from: "09:00", to: "17:00" }];
export const defaultWeekly: WeeklyHours = { Monday: nine, Tuesday: nine, Wednesday: nine, Thursday: nine, Friday: nine, Saturday: [], Sunday: [] };

/** The hours open on one date: a day off beats everything, a day with its own hours beats the usual week. */
export function hoursOn(ymd: string, weekday: string, h: { weekly: WeeklyHours; daysOff?: string[]; special?: Record<string, Span[]> }): Span[] {
  if (h.daysOff?.includes(ymd)) return [];
  return h.special?.[ymd] ?? h.weekly[weekday] ?? [];
}
/** "4" or "4 a day" → 4; "No limit", empty or nonsense → no limit. */
export const limitOf = (v: unknown) => {
  const n = parseInt(String(v ?? ""));
  return n > 0 ? n : null;
};
/** How far ahead a type can be booked: "60 days" → 60, "2 weeks" → 14. */
export const windowDaysOf = (v: unknown) => {
  const n = limitOf(v);
  return n === null ? null : /week/i.test(String(v)) ? n * 7 : /month/i.test(String(v)) ? n * 30 : n;
};
/** The date, weekday and minutes past midnight of an instant, as a clock in `tz` shows it. */
export function localParts(at: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, day: p.weekday, mins: Number(p.hour) * 60 + Number(p.minute) };
}

type Booked = { status?: string; start_at: string; event_type_id?: string };
/** Has this date reached the daily limit, either for everything or for this one type? */
export function dayIsFull(ymd: string, tz: string, booked: Booked[], typeId: string | null, all: number | null, forType: number | null) {
  if (!all && !forType) return false;
  const that = booked.filter((b) => b.status !== "cancelled" && localParts(new Date(b.start_at), tz).ymd === ymd);
  return (!!all && that.length >= all) || (!!forType && that.filter((b) => b.event_type_id === typeId).length >= forType);
}
