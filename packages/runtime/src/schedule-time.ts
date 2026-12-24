/** How often a reminder or a report comes back. */
export type Repeat = "once" | "daily" | "weekdays" | "weekly" | "monthly";

/** Reads YYYY-MM-DDTHH:mm as local time. Throws when there is no such day or time. */
export function parseLocal(text: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (match === null) throw new Error("The time must be YYYY-MM-DDTHH:mm");
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const date = new Date(year, month - 1, day, hour, minute);
  // Date turns February 30 into March.
  if (date.getMonth() !== month - 1 || date.getDate() !== day || hour > 23 || minute > 59) throw new Error(`There is no time ${text}`);
  return date;
}

/**
 * The first time after `after`, in ms; undefined when there is none.
 * It counts in local days from the first time, so the hour stays the same when the clocks change,
 * and a monthly one on the 31st comes on the last day of a shorter month without moving there for good.
 */
export function nextTime(first: string, repeat: Repeat, after: number): number | undefined {
  const start = parseLocal(first);
  if (repeat === "once") return start.getTime() > after ? start.getTime() : undefined;
  const [year, month, day, hour, minute] = [start.getFullYear(), start.getMonth(), start.getDate(), start.getHours(), start.getMinutes()];
  const from = new Date(Math.max(after, start.getTime() - 1));
  if (repeat === "monthly") {
    let months = (from.getFullYear() - year) * 12 + from.getMonth() - month;
    for (; ; months += 1) {
      const last = new Date(year, month + months + 1, 0).getDate();
      const time = new Date(year, month + months, Math.min(day, last), hour, minute).getTime();
      if (time > from.getTime()) return time;
    }
  }
  const time = new Date(from.getFullYear(), from.getMonth(), from.getDate(), hour, minute);
  const fits = () =>
    time.getTime() > from.getTime() &&
    (repeat === "daily" || (repeat === "weekly" ? time.getDay() === start.getDay() : time.getDay() % 6 !== 0));
  while (!fits()) time.setDate(time.getDate() + 1);
  return time.getTime();
}
