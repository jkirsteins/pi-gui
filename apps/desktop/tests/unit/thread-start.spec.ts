import { mkdtemp, realpath } from "node:fs/promises";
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
  const starts = new Map<string, ThreadStartRecord>();
  const createOptions: Record<string, unknown>[] = [];
  const handOvers: { id: string; ref: SessionRef }[] = [];
  const messages: { ref: SessionRef; text: string }[] = [];
  const host = {
    initialize: async () => undefined,
    workspaceRefFromState: (id: string) =>
      id === "P1" ? { workspaceId: "P1", path: "/tmp/P1" } : undefined,
    resolveExtensionFlags: async () => ({ applied: {}, chosen: {} }),
    worktreeRoot,
    worktreeManager: {
      createWorktree: async (_root: unknown, input: { path: string; displayName: string }) => {
        calls.push("createWorktree");
        return { path: input.path, displayName: input.displayName };
      },
      destroyWorktree: async () => {
        calls.push("destroyWorktree");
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
    refreshState: async () => {
      if (options.failRefresh) throw new Error("list failed");
    },
    setPendingAutoTitle: () => undefined,
    getPendingAutoTitle: () => undefined,
    clearPendingAutoTitle: () => undefined,
    sessionFromState: () => undefined,
    sendMessageToSession: async (ref: SessionRef, text: string) => {
      messages.push({ ref, text });
    },
    putThreadStart: (record: ThreadStartRecord) => {
      starts.set(record.id, record);
    },
    removeThreadStart: (id: string) => {
      starts.delete(id);
    },
    handOverThreadStart: async (id: string, ref: SessionRef) => {
      handOvers.push({ id, ref });
    },
  };
  return { host: host as never, calls, starts, createOptions, handOvers, messages };
}

const input = (extra: Partial<StartThreadInput>): StartThreadInput => ({
  rootWorkspaceId: "P1",
  environment: "local",
  prompt: "Hi",
  attachments: [],
  ...extra,
});

test("a failed pi session removes the worktree, and a failed refresh still opens the thread", async () => {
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
  expect(failed.calls.filter((call) => call === "destroyWorktree")).toHaveLength(1);
  expect(failed.messages).toEqual([]);
  expect(failed.handOvers).toEqual([]);

  const ok = await makeHost({ failRefresh: true });
  const started = await beginThreadStart(ok.host, input({ prompt: "Again" }));
  await started.done;
  expect(ok.createOptions[0]).toMatchObject({ sessionId: started.record.sessionId });
  expect(ok.handOvers).toHaveLength(1);
  expect(ok.handOvers[0]!.id).toBe(started.record.id);
  expect(sessionKey(ok.handOvers[0]!.ref)).toBe(started.record.id);
  expect(ok.starts.has(started.record.id)).toBe(false);
  expect(ok.messages).toEqual([{ ref: ok.handOvers[0]!.ref, text: "Again" }]);
});
