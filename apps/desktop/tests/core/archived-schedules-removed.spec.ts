import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  runScheduledTaskRuntimeTool,
  selectSession,
} from "../helpers/electron-app";
import {
  archiveFromSidebar,
  childOf,
  childRef,
  createChild,
  createWakeUp,
  isTitleRequest,
  scheduledTask,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  type StopWorkRig,
} from "../helpers/stop-work-rig";

interface SavedFile {
  version: number;
  tasks: Array<Record<string, unknown> & { id: string }>;
}

async function readSaved(userDataDir: string): Promise<SavedFile> {
  return JSON.parse(await readFile(join(userDataDir, "scheduled-tasks.json"), "utf8")) as SavedFile;
}

async function savedTaskIds(userDataDir: string): Promise<string[]> {
  return (await readSaved(userDataDir)).tasks.map((task) => task.id);
}

async function createNewThreadTask(rig: StopWorkRig, origin: SessionRef, title: string) {
  const result = await runScheduledTaskRuntimeTool(rig.harness, {
    toolName: "create_scheduled_task",
    sessionRef: origin,
    params: {
      title,
      instruction: "Check the task.",
      repeat: "interval",
      every_minutes: 30,
    },
  });
  const taskId = result.details?.taskId;
  if (typeof taskId !== "string") throw new Error(JSON.stringify(result.details));
  return taskId;
}

test("archiving a thread deletes the schedules it created", async () => {
  test.setTimeout(90_000);
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("archived-schedules-created"),
    reply: () => ({ text: "ok" }),
  });
  try {
    await createNamedThread(rig.window, "Thread A");
    const a = await selectedRef(rig.window);
    await createNamedThread(rig.window, "Thread B");
    const b = await selectedRef(rig.window);
    const created = await createNewThreadTask(rig, a, "Created by A");
    const wakeB = await createWakeUp(rig.harness, b, "B wake-up");

    await archiveFromSidebar(rig.window, "Thread A");

    await expect.poll(async () => (await sessionOf(rig.window, a))?.archivedAt).toBeTruthy();
    await expect.poll(async () => scheduledTask(rig.window, created)).toBeUndefined();
    expect(await savedTaskIds(rig.userDataDir)).not.toContain(created);
    expect((await scheduledTask(rig.window, wakeB))?.status).toBe("active");

    await rig.window.getByTestId("sidebar-scheduled").click();
    await expect(rig.window.getByTestId("scheduled-tasks-view")).toBeVisible();
    await rig.window.getByTestId("scheduled-task-filter-all").click();
    await expect(
      rig.window.getByTestId("scheduled-task-row").filter({ hasText: "B wake-up" }),
    ).toHaveCount(1);
    await expect(
      rig.window.getByTestId("scheduled-task-row").filter({ hasText: "Created by A" }),
    ).toHaveCount(0);
  } finally {
    await rig.close();
  }
});

test("archive_child_threads deletes the archived child's schedules", async () => {
  test.setTimeout(90_000);
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("archived-schedules-agent"),
    reply: () => ({ text: "Child done" }),
  });
  try {
    await createNamedThread(rig.window, "Parent thread");
    const parent = await selectedRef(rig.window);
    const created = await createChild(rig.harness, parent, "CHILD: finish quickly");
    const child = await childOf(rig.window, parent, String(created.details?.childSessionId));
    const ref = childRef(child);
    await expect.poll(async () => (await sessionOf(rig.window, ref))?.status).toBe("idle");
    const taskId = await createWakeUp(rig.harness, ref);
    expect((await scheduledTask(rig.window, taskId))?.status).toBe("active");

    const archived = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "archive_child_threads",
      sessionRef: parent,
      params: { thread_ids: [child.id] },
    });
    expect(archived.details?.archived).toEqual([child.id]);

    await expect.poll(async () => scheduledTask(rig.window, taskId)).toBeUndefined();
    expect(await savedTaskIds(rig.userDataDir)).not.toContain(taskId);
  } finally {
    await rig.close();
  }
});

test("startup deletes schedules of archived threads and keeps those of unknown threads", async () => {
  test.setTimeout(120_000);
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("archived-schedules-startup"),
    reply: () => ({ text: "ok" }),
  });
  const { userDataDir, workspacePath } = rig;
  let a: SessionRef;
  let b: SessionRef;
  let wakeA: string;
  let createdByA: string;
  let wakeB: string;
  let nextRunB: string | undefined;
  try {
    await createNamedThread(rig.window, "Thread A");
    a = await selectedRef(rig.window);
    await createNamedThread(rig.window, "Thread B");
    b = await selectedRef(rig.window);
    wakeA = await createWakeUp(rig.harness, a, "A wake-up");
    createdByA = await createNewThreadTask(rig, a, "Created by A");
    wakeB = await createWakeUp(rig.harness, b, "B wake-up");
    nextRunB = (await scheduledTask(rig.window, wakeB))?.nextRunAt;
  } finally {
    await rig.harness.close();
  }

  const saved = await readSaved(userDataDir);
  const template = saved.tasks.find((task) => task.id === wakeA)!;
  const ghost = {
    ...template,
    id: "ghost-task",
    title: "Ghost",
    status: "paused",
    nextRunAt: undefined,
    originSessionId: undefined,
    target: { kind: "existing-thread", workspaceId: a.workspaceId, sessionId: "ghost-session" },
  };
  saved.tasks.push(ghost);
  await writeFile(join(userDataDir, "scheduled-tasks.json"), `${JSON.stringify(saved, null, 2)}\n`);

  const catalogsPath = join(userDataDir, "catalogs.json");
  const catalogs = JSON.parse(await readFile(catalogsPath, "utf8")) as {
    sessions: Array<{ sessionRef: SessionRef; archivedAt?: string }>;
  };
  catalogs.sessions = catalogs.sessions.map((session) =>
    session.sessionRef.workspaceId === a.workspaceId && session.sessionRef.sessionId === a.sessionId
      ? { ...session, archivedAt: new Date().toISOString() }
      : session,
  );
  await writeFile(catalogsPath, `${JSON.stringify(catalogs, null, 2)}\n`);
  const expectedGhost = (await readSaved(userDataDir)).tasks.find(
    (task) => task.id === "ghost-task",
  );

  const second = await launchDesktop(userDataDir, {
    agentDir: join(userDataDir, "agent"),
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await second.firstWindow();
    await expect
      .poll(async () => (await getDesktopState(window)).workspaces.some((w) => w.sessions.length))
      .toBeTruthy();
    const state = await getDesktopState(window);
    const ids = state.scheduledTasks.map((task) => task.id);
    expect(ids).not.toContain(wakeA);
    expect(ids).not.toContain(createdByA);
    expect(ids).toContain("ghost-task");
    expect(state.scheduledTasks.find((task) => task.id === wakeB)).toMatchObject({
      status: "active",
      nextRunAt: nextRunB,
    });
    const after = await readSaved(userDataDir);
    expect(after.tasks.map((task) => task.id).sort()).toEqual([wakeB, "ghost-task"].sort());
    expect(after.tasks.find((task) => task.id === "ghost-task")).toEqual(expectedGhost);
  } finally {
    await second.close();
  }
});

test("send_message_to_thread to an archived thread is refused", async () => {
  test.setTimeout(90_000);
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("archived-send-refused"),
    reply: () => ({ text: "ok" }),
  });
  try {
    await createNamedThread(rig.window, "Thread B");
    const b = await selectedRef(rig.window);
    await createNamedThread(rig.window, "Thread A");
    const a = await selectedRef(rig.window);
    await archiveFromSidebar(rig.window, "Thread B");
    await expect.poll(async () => (await sessionOf(rig.window, b))?.archivedAt).toBeTruthy();
    const requestsBefore = rig.server.requests.length;

    const result = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: a,
      params: { thread_id: b.sessionId, message: "SHOULD NOT ARRIVE" },
    });

    expect(result.details?.error).toBeTruthy();
    expect(result.details?.status).not.toBe("sent");
    expect(result.details?.status).not.toBe("queued");
    // Barrier: a message to live thread C goes through the same delivery path after the refused
    // one. Requests are attributed by the session pi sends with them, never by their text. Once
    // C's request has arrived and the threads are idle again, a delivery to B that was only
    // deferred would have started by now.
    await createNamedThread(rig.window, "Thread C");
    const c = await selectedRef(rig.window);
    const barrier = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: a,
      params: { thread_id: c.sessionId, message: "BARRIER MESSAGE" },
    });
    expect(barrier.details?.error).toBeUndefined();
    const agentRequests = () =>
      rig.server.requests.slice(requestsBefore).filter((request) => !isTitleRequest(request));
    await expect
      .poll(() => agentRequests().some((request) => request.sessionId === c.sessionId), {
        timeout: 30_000,
      })
      .toBe(true);
    for (const ref of [a, b, c]) {
      await expect.poll(async () => (await sessionOf(rig.window, ref))?.status).toBe("idle");
    }
    expect((await sessionOf(rig.window, b))?.archivedAt).toBeTruthy();
    const requests = agentRequests();
    // Every agent request names its session, so none can be hiding as C's; none is B's.
    expect(requests.filter((request) => request.sessionId === undefined)).toEqual([]);
    expect(requests.filter((request) => request.sessionId === b.sessionId)).toEqual([]);
    expect(requests.every((request) => request.sessionId === c.sessionId)).toBe(true);
  } finally {
    await rig.close();
  }
});
