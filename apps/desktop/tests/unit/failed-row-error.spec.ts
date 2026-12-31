import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";

// jiti, because these modules load the ESM driver package. Uncached, so later specs do not get its copies.
const load = <T>(path: string) =>
  createJiti(__filename, { moduleCache: false }).import(
    join(__dirname, "../../electron", path),
  ) as Promise<T>;

const ref = { workspaceId: "w", sessionId: "s" };

interface State {
  unsentMessagesBySession: Map<string, unknown[]>;
  sessionErrorsBySession: Map<string, { message: string }>;
  transcriptCache: Map<string, { label?: string }[]>;
  liveStatusBySession: Map<string, string>;
}

interface Store {
  state: { lastError?: string };
  handleSessionEvent(event: unknown): Promise<void>;
}

/** What a run failure with this unsent message id leaves, on a thread that keeps message "kept". */
async function failRun(unsentMessageId: string | undefined) {
  const { DesktopAppStore } = await load<{ DesktopAppStore: { prototype: object } }>(
    "application/app-store.ts",
  );
  const { SessionStateMap } = await load<{ SessionStateMap: new () => State }>(
    "conversation/session-state-map.ts",
  );
  const sessionState = new SessionStateMap();
  sessionState.unsentMessagesBySession.set("w:s", [{ id: "kept", text: "hi", attachments: [] }]);
  const ended: string[] = [];
  const store = Object.assign(Object.create(DesktopAppStore.prototype) as Store, {
    sessionState,
    state: { mergeQueue: [], workspaces: [] },
    threadActivity: { runEnded: () => ended.push("activity") },
    activityRefs: new Map(),
    providerLimits: { handle: () => ended.push("limits") },
    threadPauses: { runEnded: () => ended.push("pauses") },
    refreshSessionCommands: async () => undefined,
    streamingUiPublisher: {
      shouldDefer: () => false,
      cancel: () => undefined,
      observe: () => undefined,
    },
    runtimeByWorkspace: new Map(),
    orchestrationOwner: {
      handleChildSessionEvent: () => ended.push("orchestration"),
      hasOrchestrationChildSession: () => false,
      hasOrchestrationParentSession: () => false,
    },
    refreshOrchestrationForSessions: () => undefined,
    applyExtensionUiOnlyEvent: async () => false,
    sessionFromState: () => ({ status: "running" }),
    markSessionViewedIfActivelyViewed: () => undefined,
    syncDerivedSessionState: (next: unknown) => next,
    schedulePersistUiState: () => undefined,
    emit: () => ({}),
    publishSelectedTranscriptFor: () => undefined,
    emitSessionEvent: async () => undefined,
  });
  await store.handleSessionEvent({
    type: "runFailed",
    sessionRef: ref,
    timestamp: new Date().toISOString(),
    error: { message: "no key", code: "SEND_FAILED" },
    ...(unsentMessageId ? { unsentMessageId } : {}),
  });
  return {
    lastError: store.state.lastError,
    threadError: sessionState.sessionErrorsBySession.get("w:s")?.message,
    items: (sessionState.transcriptCache.get("w:s") ?? []).map((item) => item.label),
    status: sessionState.liveStatusBySession.get("w:s"),
    ended,
  };
}

const ran = ["activity", "limits", "pauses", "orchestration"];

test("a run failure shown on a failed message's row leaves no thread error", async () => {
  expect(await failRun("kept")).toEqual({
    lastError: undefined,
    threadError: undefined,
    items: [],
    status: "failed",
    ended: ran,
  });
});

for (const [name, id] of [
  ["a command", undefined],
  ["a message that keeps no row, like a queued edit or a phone's", "other"],
] as const) {
  test(`a run failure of ${name} keeps its thread error`, async () => {
    expect(await failRun(id)).toEqual({
      lastError: "no key",
      threadError: "no key",
      items: ["no key"],
      status: "failed",
      ended: ran,
    });
  });
}
