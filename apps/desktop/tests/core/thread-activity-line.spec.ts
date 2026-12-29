import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import { WORKFLOWS_FILE_VERSION, type WorkflowRecord } from "../../contracts/workflows";
import { writeWorkflowsFile } from "../../electron/workflows/workflow-store";
import {
  emitTestSessionEvent,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  selectSession,
  setThreadActivitySummary,
  tickThreadActivity,
} from "../helpers/electron-app";

const FLOW_TITLE = "Epic flow";
const OTHER_TITLE = "Other thread";

async function launchScene() {
  const userDataDir = await makeUserDataDir("pi-thread-activity-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("thread-activity");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const flow = await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: FLOW_TITLE,
    userText: "Run the epic",
    assistantText: "Started",
  });
  await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: OTHER_TITLE,
    userText: "Something else",
    assistantText: "Ok",
  });
  const record: WorkflowRecord = {
    id: "wf-1",
    workspaceId: workspacePath,
    sessionId: flow.sessionId,
    projectWorkspaceId: workspacePath,
    parentTask: "TASK-1",
    parentTitle: "Epic",
    concurrency: 1,
    nodes: [
      { taskId: "TASK-1.1", title: "First", ordinal: 1, waitsOn: [], status: "failed", error: "x" },
      { taskId: "TASK-1.2", title: "Second", ordinal: 2, waitsOn: ["TASK-1.1"], status: "waiting" },
    ],
  };
  expect(WORKFLOWS_FILE_VERSION).toBe(1);
  await writeWorkflowsFile(join(userDataDir, "workflows.json"), [record]);

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await selectSession(window, OTHER_TITLE);
  const row = window.locator(`.session-row[data-session-id="${flow.sessionId}"]`);
  const progress = row.locator(".session-row__workflow-progress");
  const activity = row.locator(".session-row__activity");
  const ref: SessionRef = { workspaceId: workspacePath, sessionId: flow.sessionId };
  const snapshot = (status: "running" | "idle") => ({
    ref,
    workspace: { workspaceId: workspacePath, path: workspacePath, displayName: "workspace" },
    title: FLOW_TITLE,
    status,
    updatedAt: new Date().toISOString(),
    preview: "",
    ...(status === "running" ? { runningRunId: "run-1" } : {}),
  });
  const emit = (event: Record<string, unknown>) =>
    emitTestSessionEvent(harness, {
      sessionRef: ref,
      timestamp: new Date().toISOString(),
      runId: "run-1",
      ...event,
    } as unknown as SessionDriverEvent);

  return { harness, window, row, progress, activity, snapshot, emit, workspacePath };
}

test("sidebar shows the activity line next to the roll-up subtitle", async () => {
  test.setTimeout(90_000);
  const { harness, window, row, progress, activity, snapshot, emit } = await launchScene();
  try {
    await expect(progress).toHaveCount(1);
    const progressText = await progress.innerText();
    expect(progressText.length).toBeGreaterThan(0);
    await expect(activity).toHaveCount(0);

    await emit({ type: "sessionUpdated", snapshot: snapshot("running") });
    await emit({ type: "assistantDelta", text: "Checking the merge queue" });
    await emit({ type: "assistantMessageEnded" });
    await tickThreadActivity(harness);
    await expect(activity).toHaveCount(1);
    await expect(activity).toHaveText("Checking the merge queue");
    await expect(activity).toHaveAttribute("data-activity-source", "output");
    await expect(progress).toHaveCount(1);
    await expect(progress).toHaveText(progressText);

    await setThreadActivitySummary(harness, "Waiting for 2 subtasks");
    await emit({ type: "runCompleted", snapshot: snapshot("idle") });
    await expect(activity).toHaveText("Waiting for 2 subtasks");
    await expect(activity).toHaveAttribute("data-activity-source", "summary");

    const style = await row.evaluate((element) => ({
      activity: getComputedStyle(element.querySelector(".session-row__activity")!).fontStyle,
      progress: getComputedStyle(element.querySelector(".session-row__workflow-progress")!)
        .fontStyle,
    }));
    expect(style).toEqual({ activity: "italic", progress: "normal" });
    const progressBox = (await progress.boundingBox())!;
    const activityBox = (await activity.boundingBox())!;
    expect(activityBox.y).toBeGreaterThan(progressBox.y);

    await selectSession(window, FLOW_TITLE);
    const topbar = window.getByTestId("topbar");
    await expect(topbar).not.toContainText("Waiting for 2 subtasks");
    await expect(topbar).not.toContainText("Checking the merge queue");
  } finally {
    await harness.close();
  }
});

test("stop after partial output gets an end summary", async () => {
  test.setTimeout(90_000);
  const { harness, activity, snapshot, emit } = await launchScene();
  try {
    await emit({ type: "sessionUpdated", snapshot: snapshot("running") });
    await emit({ type: "assistantDelta", text: "Half way through the fix" });
    await emit({ type: "assistantMessageEnded" });
    await setThreadActivitySummary(harness, "Stopped while fixing tests");
    await emit({ type: "sessionUpdated", snapshot: snapshot("idle") });
    await expect(activity).toHaveText("Stopped while fixing tests");
    await expect(activity).toHaveAttribute("data-activity-source", "summary");
  } finally {
    await harness.close();
  }
});

test("a removed and re-added thread shows no stale line", async () => {
  test.setTimeout(90_000);
  const { harness, window, row, activity, snapshot, emit, workspacePath } = await launchScene();
  try {
    await emit({ type: "sessionUpdated", snapshot: snapshot("running") });
    await emit({ type: "assistantDelta", text: "Checking the merge queue" });
    await emit({ type: "assistantMessageEnded" });
    await tickThreadActivity(harness);
    await setThreadActivitySummary(harness, "Waiting for 2 subtasks");
    await emit({ type: "runCompleted", snapshot: snapshot("idle") });
    await expect(activity).toHaveText("Waiting for 2 subtasks");

    await window.evaluate((id) => window.piApp!.removeWorkspace(id), workspacePath);
    await expect(row).toHaveCount(0);
    await window.evaluate((path) => window.piApp!.addWorkspacePath(path), workspacePath);
    await expect(row).toHaveCount(1);
    await expect(row.locator(".session-row__activity")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
