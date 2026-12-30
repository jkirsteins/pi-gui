import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { SessionManager, type AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import { SessionSupervisor } from "../dist/session-supervisor.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";
import { forcePersistPiSession } from "../dist/compat/pi-session-persistence.js";

const assistant = (text: string) => ({
  role: "assistant" as const,
  content: [{ type: "text" as const, text }],
  api: "openai-completions" as const,
  provider: "fixture",
  model: "fixture",
  usage: {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
  stopReason: "stop" as const,
  timestamp: Date.now(),
});

await test("A thread reopens at the chosen point for each kind of switch", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-branch-switch-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(workspacePath);
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  const runtimes: AgentSessionRuntime[] = [];
  const supervisor = new SessionSupervisor({
    agentDir,
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (options) => {
      const runtime = await createAgentSessionRuntimeWithNpmFallback(options);
      runtimes.push(runtime);
      return runtime;
    },
  });
  const workspace = await supervisor.registerWorkspace(workspacePath);
  const snapshot = await supervisor.createSession(workspace);
  const manager = runtimes[0]!.session.sessionManager;
  const say = (content: string) =>
    manager.appendMessage({ role: "user", content, timestamp: Date.now() });
  const firstId = say("one");
  manager.appendMessage(assistant("answer to one"));
  say("two");
  const lastId = manager.appendMessage(assistant("answer to two"));
  forcePersistPiSession(manager);

  const reopened = () => SessionManager.open(manager.getSessionFile()!);
  const assertFileMatchesMemory = (label: string) =>
    assert.deepEqual(
      reopened().buildSessionContext().messages,
      manager.buildSessionContext().messages,
      label,
    );
  const treeLeafId = async () => (await supervisor.getSessionTree(snapshot.ref)).leafId;

  const beforeFirstId = manager.getEntry(firstId)!.parentId;
  await supervisor.navigateSessionTree(snapshot.ref, firstId);
  assertFileMatchesMemory("before the first message");
  assert.equal(await treeLeafId(), beforeFirstId);

  await supervisor.navigateSessionTree(snapshot.ref, lastId);
  assertFileMatchesMemory("a later point");
  assert.equal(await treeLeafId(), lastId);

  const count = manager.getEntries().length;
  const answerToOne = manager
    .getEntries()
    .find((entry) => entry.type === "message" && entry.parentId === firstId)!;
  // Extensions pass a label; the app's own type leaves it out.
  await supervisor.navigateSessionTree(snapshot.ref, answerToOne.id, { label: "kept" } as object);
  assertFileMatchesMemory("a point with a label");
  assert.deepEqual(
    reopened()
      .getEntries()
      .slice(count)
      .map((entry) => entry.type),
    ["label"],
  );
  await supervisor.closeSession(snapshot.ref);
});
