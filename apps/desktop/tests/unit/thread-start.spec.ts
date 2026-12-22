import { mkdtemp, realpath } from "node:fs/promises";
import { createJiti } from "jiti";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { sessionKey, type SessionRef } from "@pi-gui/session-driver";
import type { StartThreadInput } from "../../contracts/desktop-state";
import type { ThreadStartRecord } from "../../contracts/thread-start";
import { beginThreadStart } from "../../electron/workspace/app-store-worktree";

async function makeHost(options: { failSession?: boolean; failRefresh?: boolean }) {
  const worktreeRoot = await realpath(await mkdtemp(join(tmpdir(), "thread-start-")));
  const calls: string[] = [];
  const events: string[] = [];
  const starts = new Map<string, ThreadStartRecord>();
  const createOptions: Record<string, unknown>[] = [];
  const handOvers: { id: string; ref: SessionRef }[] = [];
  const messages: { ref: SessionRef; text: string }[] = [];
  const destroyed: { path: string; branchName?: string }[] = [];
  const created: { path: string; displayName: string; branchName?: string }[] = [];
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
          ref: { workspaceId: workspace.workspaceId, sessionId: opts.sessionId! },
          title: "New thread",
          status: "idle",
        };
      },
      generateThreadTitle: async () => undefined,
    },
    buildCreateSessionOptions: async () => ({}),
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
    sendMessageToSession: async (ref: SessionRef, text: string) => {
      events.push(`send:${text}:${starts.has(startId)}`);
      messages.push({ ref, text });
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
