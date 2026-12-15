import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  emitTestSessionEvent,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  selectSession,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

const PARENT_TITLE = "Lead task";
const CHILD_TITLE = "Worker task";

interface Scene {
  readonly harness: Harness;
  readonly window: Page;
  readonly parentId: string;
  readonly childRef: SessionRef;
  readonly workspacePath: string;
}

async function openScene(name: string, parentTitle = PARENT_TITLE): Promise<Scene> {
  const userDataDir = await makeUserDataDir(`pi-child-activity-${name}-`);
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(`child-activity-${name}`);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const parent = await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: parentTitle,
    userText: "Plan the work",
    assistantText: "Started a worker",
  });
  const child = await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: CHILD_TITLE,
    userText: "Do the work",
    assistantText: "Working on it",
  });
  const now = new Date().toISOString();
  const link: OrchestrationChildThread = {
    id: "child-link",
    parentWorkspaceId: workspacePath,
    parentSessionId: parent.sessionId,
    childWorkspaceId: workspacePath,
    childSessionId: child.sessionId,
    title: child.title,
    goal: "Do the work",
    status: "complete",
    latestTranscript: "fixture",
    transcript: [],
    evidence: [],
    createdAt: now,
    updatedAt: now,
  };
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: parent.sessionId,
      orchestrationChildren: [link],
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  // Parents start collapsed; open this one so the worker row exists.
  await window
    .getByRole("button", { name: `Expand children of ${parentTitle}`, exact: true })
    .click();
  await expect(window.locator(`.session-row[data-session-id="${child.sessionId}"]`)).toBeVisible();
  return {
    harness,
    window,
    parentId: parent.sessionId,
    childRef: { workspaceId: workspacePath, sessionId: child.sessionId },
    workspacePath,
  };
}

function row(scene: Scene, sessionId: string) {
  return scene.window.locator(`.session-row[data-session-id="${sessionId}"]`);
}

async function setChildStatus(
  scene: Scene,
  status: "running" | "idle",
  runId: string,
): Promise<void> {
  const timestamp = new Date().toISOString();
  const snapshot = {
    ref: scene.childRef,
    workspace: {
      workspaceId: scene.workspacePath,
      path: scene.workspacePath,
      displayName: "workspace",
    },
    title: CHILD_TITLE,
    status,
    updatedAt: timestamp,
    preview: status === "running" ? "Working" : "Done",
    ...(status === "running" ? { runningRunId: runId } : {}),
  };
  const event: SessionDriverEvent =
    status === "running"
      ? { type: "sessionUpdated", sessionRef: scene.childRef, timestamp, runId, snapshot }
      : { type: "runCompleted", sessionRef: scene.childRef, timestamp, runId, snapshot };
  await emitTestSessionEvent(scene.harness, event);
}

async function collapseParent(scene: Scene): Promise<void> {
  await scene.window
    .getByRole("button", { name: `Collapse children of ${PARENT_TITLE}`, exact: true })
    .click();
  await expect(row(scene, scene.childRef.sessionId)).toHaveCount(0);
}

test("parent shows the running spinner while a child runs", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("run");
  try {
    const parent = row(scene, scene.parentId);
    const mark = parent.locator(".session-row__leading .session-row__status--running");
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "none");

    await setChildStatus(scene, "running", "child-run");
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "running");
    await expect(parent.locator(".session-row__status--running")).toHaveCount(1);
    await expect(mark).toHaveCount(1);

    await collapseParent(scene);
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "running");
    await expect(parent.locator(".session-row__status--running")).toHaveCount(1);
    await expect(mark).toHaveCount(1);

    await setChildStatus(scene, "idle", "child-run");
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "none");
    await expect(parent.locator(".session-row__status--running")).toHaveCount(0);
  } finally {
    await scene.harness.close();
  }
});

test("lead and worker spinners look the same", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("look");
  try {
    await setChildStatus(scene, "running", "child-run");
    const childMark = row(scene, scene.childRef.sessionId).locator(".session-row__status--running");
    const parentMark = row(scene, scene.parentId).locator(".session-row__status--running");
    await expect(childMark).toHaveCount(1);
    await expect(parentMark).toHaveCount(1);
    const borderTop = (locator: typeof childMark) =>
      locator.evaluate((element) => getComputedStyle(element).borderTopColor);
    const running = await borderTop(childMark);
    expect(running).not.toBe("");
    expect(await borderTop(parentMark)).toBe(running);
  } finally {
    await scene.harness.close();
  }
});

test("a collapsed busy parent shows one mark", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("one");
  try {
    const parent = row(scene, scene.parentId);
    await setChildStatus(scene, "running", "child-run");
    await collapseParent(scene);
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "running");
    await expect(parent.locator(".session-row__status")).toHaveCount(1);
    await expect(parent.locator(".session-row__workers")).toHaveCount(0);
  } finally {
    await scene.harness.close();
  }
});

test("a waiting child marks its parent as waiting", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("ask");
  try {
    const parent = row(scene, scene.parentId);
    await emitTestSessionEvent(scene.harness, {
      type: "hostUiRequest",
      sessionRef: scene.childRef,
      timestamp: new Date().toISOString(),
      request: {
        kind: "select",
        requestId: "which-way",
        title: "Which way should this go?",
        options: ["Lazy picker", "Add everything"],
      },
    });
    await expect(row(scene, scene.childRef.sessionId)).toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "waiting");

    await collapseParent(scene);
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "waiting");

    await selectSession(scene.window, CHILD_TITLE).catch(async () => {
      await scene.window
        .getByRole("button", { name: `Expand children of ${PARENT_TITLE}`, exact: true })
        .click();
      await selectSession(scene.window, CHILD_TITLE);
    });
    const card = scene.window.locator("[data-question-card]");
    await expect(card).toContainText("Which way should this go?");
    await answerCard(scene.window, "Lazy picker", undefined, card);
    await expect(card).toHaveCount(0);
    await expect(parent).not.toHaveAttribute("data-sidebar-indicator", "waiting");
  } finally {
    await scene.harness.close();
  }
});

test("a merge-ready lead shows the ready mark", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("ready", "[Ready] Ship it");
  try {
    const parent = row(scene, scene.parentId);
    const mark = parent.locator(".session-row__leading .session-row__status--ready");
    const check = async () => {
      await expect(parent).toHaveAttribute("data-sidebar-indicator", "ready");
      await expect(parent.locator(".session-row__status--ready")).toHaveCount(1);
      await expect(mark).toHaveCount(1);
      await expect(mark.locator("svg")).toHaveCount(1);
      expect(await mark.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    };
    await check();
    await setChildStatus(scene, "running", "child-run");
    await expect(row(scene, scene.childRef.sessionId)).toHaveAttribute(
      "data-sidebar-indicator",
      "running",
    );
    await check();
  } finally {
    await scene.harness.close();
  }
});
