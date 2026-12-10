import { expect, test } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { TranscriptMessage } from "../../contracts/desktop-state";
import { deliverWithoutWaiting } from "../../electron/orchestration/app-store-orchestration";

type Store = Parameters<typeof deliverWithoutWaiting>[0];

const sessionRef: SessionRef = { workspaceId: "ws", sessionId: "lead" };

function fakeStore(send: (text: string, thread: Thread) => Promise<string | undefined>) {
  const thread: Thread = { status: "idle", transcript: [] };
  let listener: ((event: SessionDriverEvent) => void) | undefined;
  const store = {
    sessionFromState: () => ({ status: thread.status }),
    getSessionError: () => undefined,
    transcriptFor: () => thread.transcript,
    subscribeToSessionEvents: (next: (event: SessionDriverEvent) => void) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    },
    deliverBackgroundInstruction: (_ref: SessionRef, text: string) => {
      const sent = send(text, thread);
      listener?.({
        type: "sessionUpdated",
        sessionRef,
        timestamp: "2026-12-10T00:00:00.000Z",
      } as unknown as SessionDriverEvent);
      return sent;
    },
  } as unknown as Store;
  return store;
}

interface Thread {
  status: string;
  transcript: readonly TranscriptMessage[];
}

test("a message to an idle thread returns once its run started", async () => {
  const running = fakeStore((text, thread) => {
    thread.status = "running";
    thread.transcript = [
      {
        kind: "message",
        id: "m1",
        role: "user",
        text,
        createdAt: "2026-12-10T00:00:00.000Z",
      } as TranscriptMessage,
    ];
    return new Promise(() => undefined);
  });
  await expect(deliverWithoutWaiting(running, sessionRef, "Work on it")).resolves.toBeUndefined();

  const failing = fakeStore(() => Promise.reject(new Error("session closed")));
  await expect(deliverWithoutWaiting(failing, sessionRef, "Work on it")).rejects.toThrow(
    "session closed",
  );
});
