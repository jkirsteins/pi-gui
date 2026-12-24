import { useEffect, useState } from "react";
import type { SessionRef } from "@pi-gui/session-driver/types";
import type { PiDesktopApi } from "../../../contracts/ipc";
import type { IntentOfThread } from "../../../contracts/thread-intent";

export type ThreadIntentResult =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly intent: IntentOfThread }
  | { readonly status: "failed" };

interface Entry {
  readonly id: string;
  readonly result: ThreadIntentResult;
}

/** Reads the intent when the target or `refreshKey` changes and keeps the last answer for that target. */
export function useThreadIntent(
  api: PiDesktopApi | undefined,
  target: SessionRef | null,
  refreshKey: string,
): ThreadIntentResult {
  const [entry, setEntry] = useState<Entry | undefined>();
  const workspaceId = target?.workspaceId;
  const sessionId = target?.sessionId;
  const id = workspaceId && sessionId ? JSON.stringify([workspaceId, sessionId]) : undefined;

  useEffect(() => {
    if (!api || !workspaceId || !sessionId || !id) return;
    let current = true;
    api.getThreadIntent({ workspaceId, sessionId }).then(
      (intent) => {
        if (current) setEntry({ id, result: { status: "ready", intent } });
      },
      () => {
        if (current) setEntry({ id, result: { status: "failed" } });
      },
    );
    return () => {
      current = false;
    };
  }, [api, id, refreshKey, sessionId, workspaceId]);

  return entry && entry.id === id ? entry.result : { status: "loading" };
}
