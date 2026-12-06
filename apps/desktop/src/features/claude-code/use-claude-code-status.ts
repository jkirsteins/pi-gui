import { useCallback, useEffect, useState } from "react";
import type { ClaudeCodeStatus } from "../../../contracts/ipc";

export interface ClaudeCodeStatusView {
  /** Undefined until main has answered. */
  readonly status: ClaudeCodeStatus | undefined;
  readonly checkAgain: () => void;
}

/** What `claude auth status` found for the bundled Claude bridge, as main last read it. */
export function useClaudeCodeStatus(): ClaudeCodeStatusView {
  const [status, setStatus] = useState<ClaudeCodeStatus | undefined>();

  useEffect(() => {
    const api = window.piApp;
    if (!api) return;
    const stopListening = api.onClaudeCodeStatusChanged(setStatus);
    api
      .getClaudeCodeStatus()
      .then((current) => setStatus((latest) => latest ?? current))
      .catch((error: unknown) => console.error("[renderer] Claude Code status read failed", error));
    return stopListening;
  }, []);

  const checkAgain = useCallback(() => {
    window.piApp
      ?.checkClaudeCode()
      .catch((error: unknown) => console.error("[renderer] Claude Code check failed", error));
  }, []);

  return { status, checkAgain };
}

export function claudeCodeNeedsAttention(status: ClaudeCodeStatus | undefined): boolean {
  return status !== undefined && status.state !== "ok" && status.state !== "off";
}
