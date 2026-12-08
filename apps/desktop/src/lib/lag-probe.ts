import { useLayoutEffect } from "react";

/** Reports this component's render span to the lag probe; does nothing when the probe is off. */
export function useRenderSection(tag: string): void {
  const probe = window.piApp?.lagProbe;
  const start = probe ? performance.now() : 0;
  useLayoutEffect(() => {
    probe?.renderSection(tag, start, performance.now());
  });
}
