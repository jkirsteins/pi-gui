import { useCallback, useEffect, useState } from "react";
import type { McpWorkspaceStatus } from "../../../contracts/ipc";

export interface McpStatusView {
  /** Undefined until main has answered for this folder. */
  readonly status: McpWorkspaceStatus | undefined;
  /** Reads the state again, whatever the last read's age. */
  readonly checkAgain: () => void;
}

/**
 * One folder's live MCP state from pi. Main owns the reads: this asks for one when the folder
 * is shown and when the window regains focus (main skips it when a read finished in the last
 * 30 s), and follows main's pushes after every sign-in, sign-out and read.
 */
export function useMcpStatus(workspaceId: string | undefined): McpStatusView {
  const [latest, setLatest] = useState<McpWorkspaceStatus | undefined>();

  useEffect(() => {
    const api = window.piApp;
    if (!api || !workspaceId) return;
    const report = (reason: string) => (error: unknown) =>
      console.error(`[renderer] MCP status ${reason} failed`, error);
    const stopListening = api.onMcpStatusChanged((next) => {
      if (next.workspaceId === workspaceId) setLatest(next);
    });
    const stopFocusRefresh = api.onWindowFocused(() => {
      api.refreshMcpStatus(workspaceId, true).catch(report("refresh on focus"));
    });
    api
      .getMcpStatus(workspaceId)
      .then(setLatest)
      .then(() => api.refreshMcpStatus(workspaceId, true))
      .catch(report("read"));
    return () => {
      stopListening();
      stopFocusRefresh();
    };
  }, [workspaceId]);

  const checkAgain = useCallback(() => {
    if (!workspaceId) return;
    window.piApp
      ?.refreshMcpStatus(workspaceId, false)
      .catch((error: unknown) => console.error("[renderer] MCP status refresh failed", error));
  }, [workspaceId]);

  return { status: latest?.workspaceId === workspaceId ? latest : undefined, checkAgain };
}
