import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";

await test("a notice an extension sends while the session starts reaches the first subscriber", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-notice-"));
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

  // Like pi's MCP extension, which warns as soon as its servers have answered: the session
  // starts with the notice already sent, before createSession has returned to anyone.
  const driver = new PiSdkDriver({
    agentDir,
    catalogFilePath: join(agentDir, "catalogs.json"),
    builtinExtensions: [
      {
        name: "pi-gui-early-notice",
        displayName: "Early notice",
        description: "Warns at session start",
        factory: (pi) => {
          pi.on("session_start", (_event, ctx) => {
            ctx.ui.notify("early warning", "warning");
          });
        },
      },
    ],
  });
  const { ref } = await driver.createSession({
    workspaceId: "notice-workspace",
    path: workspacePath,
  });
  t.after(() => driver.closeSession(ref));

  const notices = (events: readonly SessionDriverEvent[]) =>
    events.flatMap((event) =>
      event.type === "hostUiRequest" && event.request.kind === "notify"
        ? [event.request.message]
        : [],
    );
  const first: SessionDriverEvent[] = [];
  const unsubscribeFirst = driver.subscribe(ref, (event) => {
    first.push(event);
  });
  const deadline = Date.now() + 5_000;
  while (notices(first).length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.deepEqual(notices(first), ["early warning"]);

  // Delivered once: another subscriber later, or the same one again, does not get it replayed.
  unsubscribeFirst();
  const second: SessionDriverEvent[] = [];
  const unsubscribeSecond = driver.subscribe(ref, (event) => {
    second.push(event);
  });
  t.after(unsubscribeSecond);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(notices(second), []);
});
