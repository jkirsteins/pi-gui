import { useLayoutEffect } from "react";

declare global {
  interface Window {
    __piRenderCounts?: Record<string, number>;
  }
}

/**
 * Counts committed renders of a component under `key` when the window runs with
 * `PI_APP_TEST_RENDER_COUNTS=1`. The flag is fixed for the window's life, so the hook order never changes.
 */
export function useRenderCount(key: string): void {
  if (!window.piApp?.renderCounts) return;
  useLayoutEffect(() => {
    const counts = (window.__piRenderCounts ??= {});
    counts[key] = (counts[key] ?? 0) + 1;
  });
}
