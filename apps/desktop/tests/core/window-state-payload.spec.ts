import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  clickSession,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
} from "../helpers/electron-app";
import { installWindowStateLog, readWindowStateLog } from "../helpers/state-push-log";

test("a window's replies and pushes carry no child records and one copy of the model list", async () => {
  test.setTimeout(240_000);
  const userDataDir = await makeUserDataDir("pi-window-payload-");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const workspacePaths: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    workspacePaths.push(await realpath(await makeWorkspace(`window-payload-${i}`)));
  }
  const first = workspacePaths[0]!;
  const parent = await seedNamedTextSessionFixture(agentDir, first, {
    title: "Parent thread",
    userText: "payload",
    assistantText: "Parent reply",
  });
  await seedNamedTextSessionFixture(agentDir, first, {
    title: "Other thread",
    userText: "payload",
    assistantText: "Other reply",
  });
  await mkdir(join(userDataDir, "orchestration-children"), { recursive: true });
  const iso = new Date("2026-01-01T00:00:00.000Z").toISOString();
  for (let n = 0; n < 20; n += 1) {
    const childThread = await seedNamedTextSessionFixture(agentDir, first, {
      title: `Child ${n}`,
      userText: "payload",
      assistantText: "Child reply",
    });
    const id = `child-${n}`;
    await writeFile(
      join(userDataDir, "orchestration-children", `${id}.json`),
      `${JSON.stringify({
        version: 1,
        child: {
          id,
          parentWorkspaceId: first,
          parentSessionId: parent.sessionId,
          childWorkspaceId: first,
          childSessionId: childThread.sessionId,
          title: `Child ${n}`,
          goal: "payload goal",
          status: "complete",
          latestTranscript: "fixture",
          transcript: [],
          evidence: [
            {
              id: `evidence-${n}`,
              childThreadId: id,
              kind: "worker_report",
              source: "worker-reported",
              status: "reported",
              title: "Report",
              detail: "e".repeat(500_000),
              createdAt: iso,
            },
          ],
          createdAt: iso,
          updatedAt: iso,
        },
      })}\n`,
    );
  }

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: workspacePaths,
    testMode: "background",
    scrubProviderEnv: true,
  });
  try {
    const window = await harness.firstWindow();
    await expect(window.locator(".session-row", { hasText: "Other thread" })).toBeVisible({
      timeout: 60_000,
    });
    await installWindowStateLog(harness);
    await window.evaluate(async () => {
      const app = globalThis.window.piApp!;
      for (const workspace of (await app.getState()).workspaces) {
        await app.loadWorkspaceRuntime(workspace.id);
      }
    });
    await clickSession(window, "Other thread");
    await expect(window.locator(".chat-header__title")).toHaveText("Other thread");
    await clickSession(window, "Parent thread");
    await expect(window.locator(".chat-header__title")).toHaveText("Parent thread");
    const shape = await window.evaluate(async () => {
      const state = await globalThis.window.piApp!.getState();
      const runtimes = Object.values(state.runtimeByWorkspace);
      return {
        count: runtimes.length,
        shared: runtimes.every((runtime) => runtime.models === runtimes[0]!.models),
      };
    });
    expect(shape.count).toBeGreaterThanOrEqual(10);
    expect(shape.shared).toBe(true);

    const log = await readWindowStateLog(harness);
    expect(log.some((entry) => entry.channel === "pi-gui:select-session")).toBe(true);
    expect(log.some((entry) => entry.channel === "pi-gui:state-request")).toBe(true);
    expect(log.some((entry) => entry.channel === "pi-gui:state-changed")).toBe(true);
    for (const entry of log) {
      expect(entry.childRecords, entry.channel).toBe(0);
      expect(entry.bytes, entry.channel).toBeLessThan(1_000_000);
    }
  } finally {
    await harness.close();
  }
});
