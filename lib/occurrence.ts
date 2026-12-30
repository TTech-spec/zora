/** When a meeting happens, shared by the screens and the server that sends reminders. */
type When = { scheduled_for: string | null; duration_min: number; repeats: "never" | "daily" | "weekly" | "biweekly" | "monthly"; overrides?: Record<string, string> | null; ended_at?: string | null };
const STEP = { never: 0, daily: 1, weekly: 7, biweekly: 14, monthly: 30 } as const;

export const dateKey = (t: number | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** The series date (before any one-off move) that is next up. */
export function nextOccurrence(m: When, from = Date.now()): number | null {
  if (!m.scheduled_for || Number.isNaN(Date.parse(m.scheduled_for))) return null;
  const len = m.duration_min * 60000;
  const d = new Date(m.scheduled_for);
  const actual = () => Date.parse(m.overrides?.[dateKey(d)] ?? d.toISOString());
  if (m.repeats === "never") return d.getTime();
  const first = new Date(d);
  for (let i = 1; i < 4000 && actual() + len <= from; i++) {
    if (m.repeats === "monthly") {
      // The 31st stays the 31st: short months use their last day, they don't push the series along.
      d.setTime(first.getTime());
      d.setDate(1);
      d.setMonth(first.getMonth() + i);
      d.setDate(Math.min(first.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else d.setDate(d.getDate() + STEP[m.repeats]);
  }
  return d.getTime();
}
/** When a meeting next happens: repeating meetings roll forward, and a one-off move wins for its date. */
export function nextStart(m: When, from = Date.now()): number | null {
  const occ = nextOccurrence(m, from);
  if (occ === null) return null;
  const moved = m.overrides?.[dateKey(occ)];
  return moved ? Date.parse(moved) : occ;
}
/**
 * Is this meeting finished for good? The call ending once doesn't finish a meeting that repeats,
 * and trying the room out the day before doesn't finish one that hasn't happened yet.
 */
export function isOver(m: Pick<When, "scheduled_for" | "repeats" | "ended_at">): boolean {
  if (!m.ended_at || (m.repeats && m.repeats !== "never" && m.scheduled_for)) return false;
  return !m.scheduled_for || Date.parse(m.ended_at) >= Date.parse(m.scheduled_for) - 15 * 60000;
}
