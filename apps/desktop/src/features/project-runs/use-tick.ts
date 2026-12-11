import { useEffect, useState } from "react";

/** The current time in ms, refreshed every second while `enabled`. */
export function useTick(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return enabled ? now : Date.now();
}
