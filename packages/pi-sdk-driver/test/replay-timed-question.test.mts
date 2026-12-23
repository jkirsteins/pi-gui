import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

await test("a late subscriber gets a timed question with only its remaining time", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-replay-timed-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(workspacePath);
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const inherited = ["PI_GUI_PROCESS_ROLE", "PI_GUI_RUNTIME_CONFIG"].map(
    (key) => [key, process.env[key]] as const,
  );
  for (const [key] of inherited) delete process.env[key];
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    for (const [key, value] of inherited) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(agentDir, "catalogs.json"),
    builtinExtensions: [
      {
        name: "pi-gui-timed-question",
        displayName: "Timed question",
        description: "Asks a question that expires",
        factory: (pi) => {
          pi.on("session_start", (_event, ctx) => {
            ctx.ui.select("Which colour?", ["Red", "Blue"], { timeout: 4000 }).catch(() => {});
          });
        },
      },
    ],
  });
  const { ref } = await driver.createSession({
    workspaceId: "replay-timed-workspace",
    path: workspacePath,
  });
  t.after(() => driver.closeSession(ref));

  await new Promise((resolve) => setTimeout(resolve, 2000));
  const events: SessionDriverEvent[] = [];
  const unsubscribe = driver.subscribe(ref, (event) => {
    events.push(event);
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  unsubscribe();

  const selects = events.flatMap((event) =>
    event.type === "hostUiRequest" && event.request.kind === "select" ? [event.request] : [],
  );
  assert.equal(selects.length, 1);
  const { timeoutMs } = selects[0]!;
  assert.ok(
    timeoutMs !== undefined && timeoutMs > 0 && timeoutMs <= 2100,
    `timeoutMs ${timeoutMs}`,
  );
});

await test("a replayed timed question that expires is dismissed, however late the listener handles it", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-replay-dismiss-"));
  const agentDir = join(root, "agent");
  const workspacePath = join(root, "workspace");
  await mkdir(agentDir);
  await mkdir(workspacePath);
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const inherited = ["PI_GUI_PROCESS_ROLE", "PI_GUI_RUNTIME_CONFIG"].map(
    (key) => [key, process.env[key]] as const,
  );
  for (const [key] of inherited) delete process.env[key];
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    for (const [key, value] of inherited) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(agentDir, "catalogs.json"),
    builtinExtensions: [
      {
        name: "pi-gui-timed-question-dismiss",
        displayName: "Timed question",
        description: "Asks a question that expires",
        factory: (pi) => {
          pi.on("session_start", (_event, ctx) => {
            ctx.ui.select("Which colour?", ["Red", "Blue"], { timeout: 3000 }).catch(() => {});
          });
        },
      },
    ],
  });
  const { ref } = await driver.createSession({
    workspaceId: "replay-dismiss-workspace",
    path: workspacePath,
  });
  t.after(() => driver.closeSession(ref));

  await new Promise((resolve) => setTimeout(resolve, 2000));
  const open = new Set<string>();
  let chain: Promise<void> = Promise.resolve();
  let first = true;
  const unsubscribe = driver.subscribe(ref, (event) => {
    if (event.type !== "hostUiRequest") return;
    const delay = first ? 2500 : 0;
    first = false;
    chain = chain.then(async () => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (event.request.kind === "select") open.add(event.request.requestId);
      else if (event.request.kind === "dismiss") open.delete(event.request.requestId);
    });
  });
  await new Promise((resolve) => setTimeout(resolve, 3500));
  await chain;
  unsubscribe();
  assert.deepEqual([...open], []);
});
