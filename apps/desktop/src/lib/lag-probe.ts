import { useLayoutEffect } from "react";

/**
 * Reports this component's render span to the lag probe. The probe is on or off for the whole
 * life of a window, so the hook order never changes; when it is off no effect is registered.
 */
export function useRenderSection(tag: string): void {
  const probe = window.piApp?.lagProbe;
  const start = probe ? performance.now() : 0;
  if (!probe) return;
  useLayoutEffect(() => {
    probe.renderSection(tag, start, performance.now());
  });
}
