import { useCallback, useRef } from "react";
import type { SessionRef } from "@pi-gui/session-driver";
import type { PiDesktopApi } from "../../../contracts/ipc";
import type { RunMcpCardAction } from "../conversation/mcp-card";

/**
 * Sends a click on a server row of the thread's MCP card to main. Main keeps the card, so the
 * result comes back as the next transcript; a failure is logged here and shown by the row.
 */
export function useMcpCardActions(
  api: PiDesktopApi | undefined,
  target: SessionRef | null,
): RunMcpCardAction {
  const targetRef = useRef(target);
  targetRef.current = target;
  return useCallback(
    (server, action) => {
      const clickedTarget = targetRef.current;
      if (!api || !clickedTarget) return;
      api
        .runMcpCardAction({ target: clickedTarget, server, action })
        .catch((error: unknown) => console.error("[renderer] MCP card action failed", error));
    },
    [api],
  );
}
