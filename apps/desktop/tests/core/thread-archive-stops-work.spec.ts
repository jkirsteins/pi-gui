import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  makeWorkspace,
  runOrchestrationRuntimeTool,
} from "../helpers/electron-app";
import {
  archiveFromSidebar,
  blockingCommand,
  childOf,
  childRef,
  createChild,
  createWakeUp,
  endsWithToolResult,
  firstUser,
  scheduledTask,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";

const FOLLOW_UP = "QUEUED FOLLOW-UP: keep going";

async function savedTaskIds(userDataDir: string): Promise<string[]> {
  const saved = JSON.parse(await readFile(join(userDataDir, "scheduled-tasks.json"), "utf8"));
  const tasks: { id: string }[] = Array.isArray(saved) ? saved : (saved.tasks ?? []);
  return tasks.map((task) => task.id);
}

test("archiving a parent stops its running child, drops its queued message and deletes its schedule", async () => {
  test.setTimeout(120_000);
  const gate = await mkdtemp(join(tmpdir(), "pi-archive-stop-"));
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("thread-archive-stops-work"),
    reply: (request) => {
      if (!firstUser(request).startsWith("CHILD:")) return { text: "Parent ok" };
      if (userMessages(request).some((message) => message.includes(FOLLOW_UP)))
        return { text: "Follow-up handled" };
      if (endsWithToolResult(request)) return { text: "Child done" };
      return { tool: "bash", args: { command: blockingCommand(gate) } };
    },
  });
  try {
    await createNamedThread(rig.window, "Parent thread");
    const parent = await selectedRef(rig.window);
    const created = await createChild(rig.harness, parent, "CHILD: wait for the gate");
    const child = await childOf(rig.window, parent, String(created.details?.childSessionId));
    const ref = childRef(child);
    // The child is inside its bash tool call.
    await expect.poll(() => existsSync(join(gate, "started")), { timeout: 30_000 }).toBe(true);
    const queued = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: parent,
      params: { thread_id: child.id, message: FOLLOW_UP },
    });
    expect(queued.details?.status).toBe("queued");
    const taskId = await createWakeUp(rig.harness, ref);
    expect((await scheduledTask(rig.window, taskId))?.status).toBe("active");

    await archiveFromSidebar(rig.window, "Parent thread");

    await expect.poll(async () => (await sessionOf(rig.window, ref))?.archivedAt).toBeTruthy();
    await expect.poll(async () => (await sessionOf(rig.window, ref))?.status).toBe("idle");
    await expect.poll(async () => scheduledTask(rig.window, taskId)).toBeUndefined();
    expect(await savedTaskIds(rig.userDataDir)).not.toContain(taskId);

    // Let the old command finish if it were still running; nothing may reach the child.
    await writeFile(join(gate, "release"), "");
    await rig.window.waitForTimeout(3_000);
    expect(
      rig.server.requests.some((request) =>
        userMessages(request).some((message) => message.includes(FOLLOW_UP)),
      ),
    ).toBe(false);
    expect((await sessionOf(rig.window, ref))?.status).toBe("idle");
  } finally {
    await writeFile(join(gate, "release"), "").catch(() => undefined);
    await rig.close();
  }
});

test("unarchiving a thread brings back no schedule", async () => {
  test.setTimeout(90_000);
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("thread-unarchive-schedule"),
    reply: () => ({ text: "ok" }),
  });
  try {
    await createNamedThread(rig.window, "Scheduled thread");
    const ref = await selectedRef(rig.window);
    const taskId = await createWakeUp(rig.harness, ref);

    await archiveFromSidebar(rig.window, "Scheduled thread");
    await expect.poll(async () => scheduledTask(rig.window, taskId)).toBeUndefined();

    await rig.window.locator(".archived-thread-group__toggle").click();
    const archivedRow = rig.window
      .locator(".session-list--archived .session-row")
      .filter({ hasText: "Scheduled thread" })
      .first();
    await archivedRow.hover();
    await archivedRow.getByLabel("Restore Scheduled thread").click();
    await expect.poll(async () => (await sessionOf(rig.window, ref))?.archivedAt).toBeFalsy();

    expect(await scheduledTask(rig.window, taskId)).toBeUndefined();
    const state = await getDesktopState(rig.window);
    expect(
      state.scheduledTasks.filter(
        (task) =>
          task.originSessionId === ref.sessionId ||
          (task.target.kind === "existing-thread" && task.target.sessionId === ref.sessionId),
      ),
    ).toEqual([]);
    expect(await savedTaskIds(rig.userDataDir)).not.toContain(taskId);
  } finally {
    await rig.close();
  }
});
