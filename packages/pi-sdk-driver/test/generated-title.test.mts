import test from "node:test";
import assert from "node:assert/strict";
import { SessionSupervisor } from "../dist/session-supervisor.js";

const ref = { workspaceId: "ws-1", sessionId: "sess-1" };

async function rename(liveName: string, title: string) {
  const supervisor = new SessionSupervisor({
    catalogStorage: {
      sessions: { upsertSession: async () => undefined },
      setSessionFile: async () => undefined,
    } as never,
  }) as unknown as {
    records: Map<string, unknown>;
    renameSession: (
      ref: typeof ref,
      title: string,
      options?: { overPlaceholders?: readonly string[] },
    ) => Promise<void>;
  };
  const names: string[] = [];
  let live = liveName;
  const record = {
    ref,
    workspace: { workspaceId: "ws-1", path: "/tmp/ws-1", displayName: "ws-1" },
    title: "New thread",
    session: {
      messages: [],
      sessionManager: {
        getSessionName: () => live,
        appendSessionInfo: (name: string) => {
          names.push(name);
          live = name;
        },
      },
    },
    status: "idle",
    updatedAt: new Date().toISOString(),
    queuedMessages: [],
    closed: false,
    listeners: new Set(),
    eventQueue: Promise.resolve(),
    pendingHostUiRequests: new Map(),
    extensionUiState: { dialogs: [], notices: [] },
    sessionCommands: [],
  };
  supervisor.records.set(`${ref.workspaceId}:${ref.sessionId}`, record);
  await supervisor.renameSession(ref, title, {
    overPlaceholders: ["New thread", "[Discuss] New thread"],
  });
  return { names, record };
}

await test("a generated title is applied over the live placeholder and keeps its tag", async () => {
  const tagged = await rename("[Discuss] New thread", "Shape the intake");
  assert.deepEqual(tagged.names, ["[Discuss] Shape the intake"]);
  assert.equal(tagged.record.title, "[Discuss] Shape the intake");

  const plain = await rename("New thread", "Shape the intake");
  assert.deepEqual(plain.names, ["Shape the intake"]);

  const manual = await rename("Manual title", "Shape the intake");
  assert.deepEqual(manual.names, []);
  assert.equal(manual.record.title, "New thread");

  const project = await rename("[Project] New thread", "Shape the intake");
  assert.deepEqual(project.names, []);
  assert.equal(project.record.title, "New thread");
});
