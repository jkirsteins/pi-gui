import type { SidebarQuietMark } from "./thread-groups";

function dayKey(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).format(date);
}

function wakeTime(
  wakeAt: string,
  now: Date,
  locale?: string,
  timeZone?: string,
): string | undefined {
  const date = new Date(wakeAt);
  if (Number.isNaN(date.getTime())) return undefined;
  const sameDay = dayKey(date, timeZone) === dayKey(now, timeZone);
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    ...(sameDay ? {} : { month: "short", day: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** The hover title of a CI or sleep mark, with the next wake-up as a local clock time. */
export function quietMarkTitle(
  mark: SidebarQuietMark,
  now: Date = new Date(),
  locale?: string,
  timeZone?: string,
): string {
  const time = mark.wakeAt ? wakeTime(mark.wakeAt, now, locale, timeZone) : undefined;
  if (mark.kind === "ci") {
    if (mark.source === "rolled-up") return "A child thread is waiting for CI checks";
    return time ? `Waiting for CI checks - next check ${time}` : "Waiting for CI checks";
  }
  const prefix = mark.source === "rolled-up" ? "A child thread is sleeping" : "Sleeping";
  return time ? `${prefix} - wakes ${time}` : prefix;
}
