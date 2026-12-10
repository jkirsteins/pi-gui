import { useSyncExternalStore } from "react";
import { formatRelativeTime } from "./string-utils";

const CLOCK_INTERVAL_MS = 30_000;
const listeners = new Set<() => void>();
let clock: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  clock ??= setInterval(() => {
    for (const notify of listeners) notify();
  }, CLOCK_INTERVAL_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && clock !== undefined) {
      clearInterval(clock);
      clock = undefined;
    }
  };
}

/** A time label that advances on one shared clock, so its row never re-renders for it. */
export function RelativeTime({ value }: { readonly value: string }): string {
  return useSyncExternalStore(
    subscribe,
    () => formatRelativeTime(value),
    () => formatRelativeTime(value),
  );
}
