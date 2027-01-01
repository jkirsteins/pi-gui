import { mkdtemp, readdir, realpath } from "node:fs/promises";
import { createJiti } from "jiti";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type { StartThreadInput } from "../../contracts/desktop-state";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import { beginThreadStart, startWorktreeThread } from "../../electron/workspace/app-store-worktree";

async function makeHost(options: {
  failSession?: boolean;
  failRefresh?: boolean;
  failArchive?: boolean;
  diskLevel?: () => "normal" | "low" | "critical";
  waitForDiskSpace?: () => Promise<void>;
}) {
  const worktreeRoot = await realpath(await mkdtemp(join(tmpdir(), "thread-start-")));
  const calls: string[] = [];
  const events: string[] = [];
  const starts = new Map<string, ThreadStartRecord>();
  const createOptions: Record<string, unknown>[] = [];
  const handOvers: { id: string; ref: SessionRef }[] = [];
  const messages: { ref: SessionRef; text: string }[] = [];
  const destroyed: { path: string; branchName?: string }[] = [];
  const created: { path: string; displayName: string; branchName?: string }[] = [];
  const submitted: { text: string; options: unknown }[] = [];
  const archived: SessionRef[] = [];
  const retired: SessionRef[] = [];
  let startId = "";
  const host = {
    initialize: async () => undefined,
    workspaceRefFromState: (id: string) =>
      id === "P1" ? { workspaceId: "P1", path: "/tmp/P1" } : undefined,
    resolveExtensionFlags: async () => ({ applied: {}, chosen: {} }),
    worktreeRoot,
    worktreeManager: {
      createWorktree: async (
        _root: unknown,
        input: { path: string; displayName: string; branchName?: string },
      ) => {
        calls.push("createWorktree");
        created.push(input);
        return { path: input.path, displayName: input.displayName };
      },
      destroyWorktree: async (_root: unknown, target: { path: string; branchName?: string }) => {
        calls.push("destroyWorktree");
        destroyed.push(target);
      },
    },
    driver: {
      syncWorkspace: async (path: string) => ({ workspace: { workspaceId: path, path } }),
      createSession: async (workspace: { workspaceId: string }, opts: { sessionId?: string }) => {
        calls.push("createSession");
        createOptions.push(opts);
        if (options.failSession) throw new Error("session failed");
        return {
          ref: {
            workspaceId: workspace.workspaceId,
            sessionId: opts.sessionId ?? "made-by-driver",
          },
          title: "New thread",
          status: "idle",
        };
      },
      generateThreadTitle: async () => undefined,
      archiveSession: async (ref: SessionRef) => {
        if (options.failArchive) throw new Error("archive failed");
        archived.push(ref);
      },
    },
    retireOwnedWorktree: (ref: SessionRef) => {
      retired.push(ref);
    },
    ownsTaskFolders: () => false,
    closeTask: async () => undefined,
    beginClosingTurn: () => false,
    buildCreateSessionOptions: async () => ({}),
    workspaceState: () => ({ workspaces: [] }),
    roleStartModel: () => undefined,
    seedSession: () => undefined,
    recordWorktree: async () => undefined,
    recordExtensionFlags: () => undefined,
    ensureSessionSubscription: async () => undefined,
    refreshState: async () => {
      events.push("refresh");
      if (options.failRefresh) throw new Error("list failed");
    },
    setPendingAutoTitle: () => undefined,
    getPendingAutoTitle: () => undefined,
    clearPendingAutoTitle: () => undefined,
    sessionFromState: () => undefined,
    sendMessageToSession: async (
      ref: SessionRef,
      text: string,
      _attachments: unknown,
      options?: { onDispatched?: () => void },
    ) => {
      events.push(`send:${text}:${starts.has(startId)}`);
      messages.push({ ref, text });
      options?.onDispatched?.();
    },
    diskLevel: options.diskLevel ?? (() => "normal" as const),
    waitForDiskSpace: options.waitForDiskSpace ?? (async () => undefined),
    submitComposerToSession: async (_ref: SessionRef, text: string, _a: unknown, o: unknown) => {
      submitted.push({ text, options: o });
    },
    putThreadStart: (record: ThreadStartRecord) => {
      startId ||= record.id;
      starts.set(record.id, record);
    },
    removeThreadStart: (id: string) => {
      events.push("remove");
      starts.delete(id);
    },
    handOverThreadStart: async (id: string, ref: SessionRef) => {
      events.push("hand-over");
      handOvers.push({ id, ref });
    },
  };
  return {
    host: host as never,
    calls,
    events,
    starts,
    createOptions,
    handOvers,
    messages,
    destroyed,
    created,
    submitted,
    archived,
    retired,
  };
}

const input = (extra: Partial<StartThreadInput>): StartThreadInput => ({
  rootWorkspaceId: "P1",
  environment: "local",
  prompt: "Hi",
  attachments: [],
  ...extra,
});

test("a failed step leaves the start failed and cleans up, and a finished start sends before it hands over", async () => {
  const failed = await makeHost({ failSession: true });
  const { record, done } = await beginThreadStart(failed.host, input({ environment: "worktree" }));
  expect(failed.starts.get(record.id)?.status).toBe("running");
  await done;
  const failedRecord = failed.starts.get(record.id)!;
  expect(failedRecord.status).toBe("failed");
  expect(failedRecord.error).toBe("session failed");
  expect(failedRecord.steps.map((step) => [step.id, step.state])).toEqual([
    ["flags", "done"],
    ["worktree", "done"],
    ["load", "done"],
    ["session", "failed"],
  ]);
  for (const step of failedRecord.steps) expect(step.durationMs).toBeGreaterThanOrEqual(0);
  expect(failed.destroyed).toEqual([
    { path: record.workspaceId, branchName: failed.created[0]!.branchName },
  ]);
  expect(failed.messages).toEqual([]);
  expect(failed.handOvers).toEqual([]);

  const refresh = await makeHost({ failRefresh: true });
  const again = await beginThreadStart(refresh.host, input({ prompt: "Again" }));
  await again.done;
  expect(refresh.events).toEqual(["refresh"]);
  const refreshed = refresh.starts.get(again.record.id)!;
  expect(refreshed.status).toBe("failed");
  expect(refreshed.error).toBe("list failed");
  expect(refreshed.steps.map((step) => [step.id, step.state])).toEqual([
    ["flags", "done"],
    ["session", "done"],
    ["publish", "failed"],
  ]);
  expect(refresh.messages).toEqual([]);
  expect(refresh.handOvers).toEqual([]);

  const ok = await makeHost({});
  const started = await beginThreadStart(ok.host, input({ prompt: "Go" }));
  await started.done;
  expect(ok.createOptions[0]).toMatchObject({ sessionId: started.record.sessionId });
  expect(ok.events).toEqual(["refresh", "send:Go:true", "hand-over", "remove"]);
  expect(ok.handOvers[0]!.id).toBe(started.record.id);
  expect(sessionKey(ok.handOvers[0]!.ref)).toBe(started.record.id);
  expect(ok.messages).toEqual([{ ref: ok.handOvers[0]!.ref, text: "Go" }]);
  expect(ok.starts.has(started.record.id)).toBe(false);
});

test("a background start whose publish fails closes the thread it made", async () => {
  const failed = await makeHost({ failRefresh: true });
  let made: SessionRef | undefined;
  await expect(
    startWorktreeThread(failed.host, {
      rootWorkspaceId: "P1",
      title: "TASK-1.2 Second",
      onCreated: (ref) => {
        made = ref;
      },
    }),
  ).rejects.toThrow("list failed");
  expect(failed.calls).toEqual(["createWorktree", "createSession"]);
  expect(made!.workspaceId).toBe(failed.created[0]!.path);
  expect(failed.archived).toEqual([made]);
  expect(failed.retired).toEqual([made]);
  expect(failed.destroyed).toEqual([]);

  const stuck = await makeHost({ failRefresh: true, failArchive: true });
  await expect(
    startWorktreeThread(stuck.host, { rootWorkspaceId: "P1", title: "TASK-1.2 Second" }),
  ).rejects.toThrow("list failed");
  expect(stuck.retired).toEqual([]);

  const ok = await makeHost({});
  const started = await startWorktreeThread(ok.host, { rootWorkspaceId: "P1", title: "Fine" });
  expect(started).toEqual({
    ref: { workspaceId: ok.created[0]!.path, sessionId: "made-by-driver" },
    path: ok.created[0]!.path,
  });
  expect(ok.archived).toEqual([]);
  expect(ok.retired).toEqual([]);
});

async function storePrototype(): Promise<Record<string, (...args: unknown[]) => Promise<unknown>>> {
  const jiti = createJiti(__filename);
  const module = (await jiti.import(
    join(__dirname, "../../electron/application/app-store.ts"),
  )) as {
    DesktopAppStore: { prototype: Record<string, (...args: unknown[]) => Promise<unknown>> };
  };
  return module.DesktopAppStore.prototype;
}

test("a hand-over changes only a window that still shows its start", async () => {
  const prototype = await storePrototype();
  const ref = { workspaceId: "P1", sessionId: "s1" };
  const run = async (view: { activeView: string; selectedStartId: string }) => {
    const calls: unknown[][] = [];
    const state = { ...view, workspaces: [], childThreadLinks: [], orchestrationChildren: [] };
    const stub = {
      state,
      initialize: async () => undefined,
      sessionFromState: () => ({ id: "s1" }),
      applyFastSessionSelection: (...args: unknown[]) => calls.push(["select", ...args]),
      startSelectedSessionHydration: (...args: unknown[]) => calls.push(["hydrate", ...args]),
      refreshState: async (...args: unknown[]) => calls.push(["refresh", ...args]),
    };
    await prototype.openStartedThread!.call(stub, "P1:s1", ref);
    expect(stub.state).toBe(state);
    return calls;
  };
  expect(await run({ activeView: "new-thread", selectedStartId: "" })).toEqual([]);
  expect(await run({ activeView: "thread-start", selectedStartId: "P1:other" })).toEqual([]);
  expect(await run({ activeView: "thread-start", selectedStartId: "P1:s1" })).toEqual([
    ["select", ref],
    ["hydrate", ref],
  ]);
});

test("a window on a dismissed failed start goes to New thread, and one on a finished start opens its thread", async () => {
  const prototype = await storePrototype();
  const view = { activeView: "thread-start", selectedStartId: "P1:s1" };
  const state = { threadStarts: [], workspaces: [{ id: "P1", sessions: [{ id: "s1" }] }] };
  expect(
    await prototype.viewAfterEndedStart!.call(
      { finishedThreadStartIds: new Set<string>() },
      view,
      state,
    ),
  ).toEqual(view);
  expect(
    await prototype.viewAfterEndedStart!.call(
      { finishedThreadStartIds: new Set(["P1:s1"]) },
      view,
      state,
    ),
  ).toEqual({
    activeView: "threads",
    selectedStartId: "",
    selectedWorkspaceId: "P1",
    selectedSessionId: "s1",
  });
});

test("a start stays listed until its first message reaches the driver", async () => {
  const { createConversationOwner } = (await createJiti(__filename).import(
    join(__dirname, "../../electron/conversation/app-store-composer.ts"),
  )) as {
    createConversationOwner: (store: never) => {
      sendMessageToSession: (...args: unknown[]) => Promise<void>;
    };
  };
  const rig = await makeHost({});
  let release!: () => void;
  const disk = new Promise<void>((resolve) => {
    release = resolve;
  });
  let diskEntered = false;
  let sendDone: Promise<void> | undefined;
  const dispatched: string[] = [];
  const owner = createConversationOwner({
    conversationState: {
      loadedTranscriptKeys: { has: () => true },
      transcriptCache: new Map(),
      sessionErrorsBySession: new Map(),
      composerDraftsBySession: new Map(),
      composerAttachmentsBySession: new Map(),
    },
    sessionFromState: () => undefined,
    recordUserMessageRecency: () => undefined,
    publishSelectedTranscriptFor: () => undefined,
    persistComposerAttachments: async () => {
      diskEntered = true;
      await disk;
    },
    driver: {
      sendUserMessage: async () => {
        dispatched.push("Go");
      },
    },
  } as never);
  Object.assign(rig.host as object, {
    sendMessageToSession: (...args: unknown[]) => {
      sendDone = owner.sendMessageToSession(...args);
      return sendDone;
    },
  });
  const started = await beginThreadStart(rig.host, input({ prompt: "Go" }));
  try {
    await expect.poll(() => diskEntered).toBe(true);
    await Promise.race([started.done, new Promise<void>((resolve) => setImmediate(resolve))]);
    expect(dispatched).toEqual([]);
    expect(rig.starts.has(started.record.id)).toBe(true);
    expect(rig.handOvers).toEqual([]);
  } finally {
    release();
    await sendDone;
    await started.done;
  }
  expect(dispatched).toEqual(["Go"]);
  expect(rig.handOvers).toHaveLength(1);
  expect(rig.starts.has(started.record.id)).toBe(false);
});

test("a critical start creates no folder before it waits for disk space", async () => {
  let level: "normal" | "low" | "critical" = "critical";
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const rig = await makeHost({ diskLevel: () => level, waitForDiskSpace: () => held });
  const worktreeRoot = (rig.host as unknown as { worktreeRoot: string }).worktreeRoot;
  const { record, done } = await beginThreadStart(rig.host, input({ environment: "worktree" }));
  const stored = rig.starts.get(record.id)!;
  expect(stored.steps.map((step) => [step.id, step.state])).toEqual([["disk", "running"]]);
  expect(stored.workspaceId.startsWith(`${worktreeRoot}/`)).toBe(true);
  expect(await readdir(worktreeRoot)).toEqual([]);
  level = "normal";
  release();
  await done;
  expect(rig.created[0]!.path).toBe(record.workspaceId);
});

test("a shell prompt whose disk turned critical during setup is queued, not run", async () => {
  let refreshed = false;
  const rig = await makeHost({ diskLevel: () => (refreshed ? "critical" : "normal") });
  const host = rig.host as unknown as { refreshState: () => Promise<void> };
  const refresh = host.refreshState;
  host.refreshState = async () => {
    await refresh();
    refreshed = true;
  };
  const { done } = await beginThreadStart(rig.host, input({ prompt: "!echo hi" }));
  await done;
  expect(rig.messages).toEqual([]);
  expect(rig.submitted).toEqual([
    { text: "!echo hi", options: { userSubmit: true, allowCommands: false } },
  ]);
});
