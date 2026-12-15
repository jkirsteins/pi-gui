import { useMemo, useRef } from "react";
import type { DesktopAppState } from "../../../contracts/desktop-state";
import { buildThreadSidebarModel, type ThreadSidebarModel } from "../../../contracts/thread-groups";

/** Rebuilds on every snapshot, so recency buckets stay fresh, but reuses rows whose inputs did not change. */
export function useThreadSidebarModel(
  snapshot: DesktopAppState | null,
): ThreadSidebarModel | undefined {
  const previous = useRef<ThreadSidebarModel | undefined>(undefined);
  return useMemo(() => {
    const model = snapshot
      ? buildThreadSidebarModel(snapshot, Date.now(), previous.current)
      : undefined;
    previous.current = model;
    return model;
  }, [snapshot]);
}
