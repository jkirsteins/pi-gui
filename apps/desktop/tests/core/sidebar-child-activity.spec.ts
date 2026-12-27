import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { contrastRatio, themePresets, type ResolvedTheme } from "../../contracts/theme";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  desktopShortcut,
  emitTestSessionEvent,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  selectSession,
  waitForSelectedSessionReady,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { createBacklogFixture, launchBacklogFixture } from "../helpers/backlog-fixtures";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

const PARENT_TITLE = "Lead task";
const CHILD_TITLE = "Worker task";

interface Scene {
  readonly harness: Harness;
  readonly window: Page;
  readonly parentId: string;
  readonly childRef: SessionRef;
  readonly workspacePath: string;
  readonly childTitle: string;
}

async function openScene(
  name: string,
  parentTitle = PARENT_TITLE,
  childTitle = CHILD_TITLE,
): Promise<Scene> {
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
    title: childTitle,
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
    childTitle,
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
    title: scene.childTitle,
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

// An injected run survives a state refresh only for a session main listens to, so open the child once.
async function listenToChild(scene: Scene): Promise<void> {
  await row(scene, scene.childRef.sessionId).locator(".session-row__select").click();
  await waitForSelectedSessionReady(scene.window, scene.childRef);
  await row(scene, scene.parentId).locator(".session-row__select").click();
  await waitForSelectedSessionReady(scene.window, {
    sessionId: scene.parentId,
    workspaceId: scene.workspacePath,
  });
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
    const spinnerLook = (locator: typeof childMark) =>
      locator.evaluate((element) => {
        const style = getComputedStyle(element);
        return [style.width, style.height, style.borderTopWidth, style.animationName];
      });
    const childLook = await spinnerLook(childMark);
    expect(childLook[3]).not.toBe("none");
    expect(await spinnerLook(parentMark)).toEqual(childLook);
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

async function choosePreset(window: Page, variant: ResolvedTheme, presetId: string, name: string) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Appearance", exact: true }).click();
  await window
    .getByRole("radio", { name: variant === "light" ? "Light" : "Dark", exact: true })
    .click();
  await window.getByLabel("Color preset").selectOption({ label: name });
  await expect(window.getByLabel("Color preset")).toHaveValue(presetId);
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.locator(".main")).toBeVisible();
}

test("a rolled-up spinner is muted", async () => {
  test.setTimeout(300_000);
  const scene = await openScene("muted");
  try {
    await setChildStatus(scene, "running", "child-run");
    const parent = row(scene, scene.parentId);
    const child = row(scene, scene.childRef.sessionId);
    const parentMark = parent.locator(".session-row__status--running");
    const childMark = child.locator(".session-row__status--running");
    for (const variant of ["light", "dark"] as const) {
      for (const preset of themePresets) {
        await choosePreset(scene.window, variant, preset.id, preset.name);
        await setChildStatus(scene, "running", "child-run");
        await expect(parent).toHaveAttribute("data-running-source", "rolled-up");
        await expect(child).toHaveAttribute("data-running-source", "own");
        await expect(parentMark).toHaveClass(/session-row__status--rolled-up/);
        await expect(childMark).not.toHaveClass(/session-row__status--rolled-up/);
        const label = `${preset.id} ${variant}`;
        const sample = await scene.window.evaluate(() => {
          const hex = (value: string) => {
            const nums = value.match(/[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [0, 0, 0, 0];
            const scale = value.startsWith("color(") ? 255 : 1;
            return `#${nums
              .slice(0, 3)
              .map((n) => n * scale)
              .map((n) => Math.round(n).toString(16).padStart(2, "0"))
              .join("")}`;
          };
          const resolve = (name: string) => {
            const probe = document.createElement("span");
            probe.style.borderTop = `3px solid var(${name})`;
            document.body.append(probe);
            const color = getComputedStyle(probe).borderTopColor;
            probe.remove();
            return hex(color);
          };
          const spinnerColor = (selector: string) =>
            hex(getComputedStyle(document.querySelector(selector)!).borderTopColor);
          const rows = document.querySelectorAll(".session-row");
          const parentRow = rows[0]!;
          const layers: number[][] = [];
          for (let el: Element | null = parentRow; el; el = el.parentElement) {
            const nums = getComputedStyle(el)
              .backgroundColor.match(/[\d.]+/g)
              ?.map(Number) ?? [0, 0, 0, 0];
            layers.push([nums[0]!, nums[1]!, nums[2]!, nums[3] ?? 1]);
          }
          let bg = [255, 255, 255];
          for (const layer of layers.reverse()) {
            const a = layer[3]!;
            bg = [0, 1, 2].map((i) => layer[i]! * a + bg[i]! * (1 - a));
          }
          return {
            running: resolve("--status-running"),
            muted: resolve("--status-running-muted"),
            parentSpinner: spinnerColor(
              '.session-row[data-running-source="rolled-up"] .session-row__status--running',
            ),
            childSpinner: spinnerColor(
              '.session-row[data-running-source="own"] .session-row__status--running',
            ),
            background: hex(`rgb(${bg.map(Math.round).join(",")})`),
          };
        });
        expect(sample.childSpinner, `${label}: own spinner`).toBe(sample.running);
        expect(sample.parentSpinner, `${label}: rolled-up spinner`).toBe(sample.muted);
        expect(sample.parentSpinner, `${label}: differs`).not.toBe(sample.childSpinner);
        expect(
          contrastRatio(sample.parentSpinner, sample.background),
          `${label}: contrast ${sample.parentSpinner} on ${sample.background}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  } finally {
    await scene.harness.close();
  }
});

test("a lead waiting on CI shows the CI mark", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("ci", "Epic", "[CI] Ship it");
  try {
    const parent = row(scene, scene.parentId);
    const child = row(scene, scene.childRef.sessionId);
    const childMark = child.locator(".session-row__leading .session-row__status--ci");
    const parentMark = parent.locator(".session-row__leading .session-row__status--ci");
    await expect(child).toHaveAttribute("data-sidebar-indicator", "ci");
    await expect(child).toHaveAttribute("data-ci-source", "own");
    await expect(childMark).toHaveCount(1);
    await expect(childMark).toHaveAttribute("title", "Waiting for CI checks");
    const look = (mark: typeof childMark) =>
      mark.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          width: style.width,
          height: style.height,
          borderStyle: style.borderTopStyle,
          animation: style.animationName,
        };
      });
    const ciLook = await look(childMark);
    expect(ciLook.borderStyle).toBe("dashed");
    expect(ciLook.animation).toBe("session-row-ci-pulse");

    await expect(parent).toHaveAttribute("data-sidebar-indicator", "ci");
    await expect(parent).toHaveAttribute("data-ci-source", "rolled-up");
    await expect(parentMark).toHaveCount(1);
    await expect(parentMark).toHaveClass(/session-row__status--rolled-up/);
    await expect(parentMark).toHaveAttribute("title", "A child thread is waiting for CI checks");
    const mutedColor = await scene.window.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.borderTop = "3px solid var(--status-running-muted)";
      document.body.append(probe);
      const color = getComputedStyle(probe).borderTopColor;
      probe.remove();
      return color;
    });
    expect(await parentMark.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(mutedColor);

    await setChildStatus(scene, "running", "ci-run");
    await expect(child).toHaveAttribute("data-sidebar-indicator", "running");
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "running");
    const spinner = child.locator(".session-row__status--running");
    await expect(spinner).toHaveCount(1);
    const spinnerLook = await look(spinner);
    expect(spinnerLook.width).toBe(ciLook.width);
    expect(spinnerLook.height).toBe(ciLook.height);
    expect(spinnerLook.animation).not.toBe("session-row-ci-pulse");

    await setChildStatus(scene, "idle", "ci-run");
    await expect(child).toHaveAttribute("data-sidebar-indicator", "ci");
    await expect(parent).toHaveAttribute("data-sidebar-indicator", "ci");
  } finally {
    await scene.harness.close();
  }
});

async function setRun(
  harness: Harness,
  workspacePath: string,
  sessionId: string,
  title: string,
  status: "running" | "idle",
  runId: string,
): Promise<void> {
  const ref: SessionRef = { workspaceId: workspacePath, sessionId };
  const timestamp = new Date().toISOString();
  const snapshot = {
    ref,
    workspace: { workspaceId: workspacePath, path: workspacePath, displayName: "workspace" },
    title,
    status,
    updatedAt: timestamp,
    preview: status === "running" ? "Working" : "Done",
    ...(status === "running" ? { runningRunId: runId } : {}),
  };
  await emitTestSessionEvent(
    harness,
    status === "running"
      ? { type: "sessionUpdated", sessionRef: ref, timestamp, runId, snapshot }
      : { type: "runCompleted", sessionRef: ref, timestamp, runId, snapshot },
  );
}

async function box(locator: ReturnType<Page["locator"]>) {
  await expect(locator).toBeVisible();
  const rect = await locator.boundingBox();
  if (!rect) throw new Error("element has no box");
  return rect;
}

test("a parent names its running workers on its backlog line", async () => {
  test.setTimeout(60_000);
  const fixture = await createBacklogFixture();
  const workspacePath = fixture.alpha;
  const parentTitle = "[Build] TASK-77: Lead task";
  const seed = (title: string) =>
    seedNamedTextSessionFixture(fixture.agentDir, workspacePath, {
      title,
      userText: "Go",
      assistantText: "Ok",
    });
  const parent = await seed(parentTitle);
  const implementer = await seed("Implementer thread");
  const helper = await seed("Helper thread");
  const grandchild = await seed("Grandchild thread");
  const now = new Date().toISOString();
  const link = (
    id: string,
    from: string,
    to: { sessionId: string; title: string },
    goal: string,
  ): OrchestrationChildThread => ({
    id,
    parentWorkspaceId: workspacePath,
    parentSessionId: from,
    childWorkspaceId: workspacePath,
    childSessionId: to.sessionId,
    title: to.title,
    goal,
    status: "complete",
    latestTranscript: "fixture",
    transcript: [],
    evidence: [],
    createdAt: now,
    updatedAt: now,
  });
  await writeFile(
    join(fixture.userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: parent.sessionId,
      orchestrationChildren: [
        link(
          "l1",
          parent.sessionId,
          implementer,
          "Role: implementer | Effort: medium | Task: Lead task",
        ),
        link("l2", parent.sessionId, helper, "Help"),
        link("l3", helper.sessionId, grandchild, "Help more"),
      ],
    }),
  );
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [workspacePath],
  });
  try {
    const parentRow = row({ window } as Scene, parent.sessionId);
    await expect(parentRow).toBeVisible();
    await expect(parentRow.locator(".session-row__running-workers")).toHaveCount(0);
    const before = (await box(parentRow)).height;
    const run = (id: string, title: string, status: "running" | "idle", runId: string) =>
      setRun(harness, workspacePath, id, title, status, runId);
    await run(implementer.sessionId, implementer.title, "running", "r-i");
    await run(helper.sessionId, helper.title, "running", "r-h");
    await run(grandchild.sessionId, grandchild.title, "running", "r-g");
    const workers = parentRow.locator(".session-row__running-workers");
    await expect(workers).toHaveText("Implementer, 2 helpers");
    await expect(parentRow.locator(".session-row__subtitle")).toHaveText(
      "TASK-77 - Implementer, 2 helpers",
    );
    const button = parentRow.getByRole("button", { name: "Open TASK-77 in Backlog" });
    const workersBox = await box(workers);
    const buttonBox = await box(button);
    const selectBox = await box(parentRow.locator(".session-row__select"));
    expect(Math.abs(workersBox.y - buttonBox.y)).toBeLessThanOrEqual(1);
    expect(workersBox.x).toBeGreaterThanOrEqual(buttonBox.x + buttonBox.width - 0.5);
    expect(workersBox.x + workersBox.width).toBeLessThanOrEqual(
      selectBox.x + selectBox.width + 0.5,
    );
    expect(Math.abs((await box(parentRow)).height - before)).toBeLessThanOrEqual(0.5);

    await run(parent.sessionId, parentTitle, "running", "r-p");
    await expect(parentRow).toHaveAttribute("data-running-source", "own");
    await expect(parentRow.locator(".session-row__running-workers")).toHaveCount(0);

    await run(parent.sessionId, parentTitle, "idle", "r-p");
    await run(implementer.sessionId, implementer.title, "idle", "r-i");
    await run(helper.sessionId, helper.title, "idle", "r-h");
    await run(grandchild.sessionId, grandchild.title, "idle", "r-g");
    await expect(parentRow).toHaveAttribute("data-sidebar-indicator", "none");
    await expect(parentRow.locator(".session-row__running-workers")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a row with no subtitle line gets the text as its own line", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("own-line");
  try {
    await listenToChild(scene);
    await scene.window.getByRole("button", { name: "Customize Sidebar" }).click();
    await scene.window.getByRole("menuitem", { name: "Grouping" }).click();
    await scene.window.getByRole("menuitemradio", { name: "Workspace", exact: true }).click();
    await expect(scene.window.locator(".recency-thread-group")).toHaveCount(0);
    // The change is saved in main before the control comes back; a state it publishes would reset the fake run.
    await expect(scene.window.getByRole("button", { name: "Customize Sidebar" })).toBeEnabled();
    await collapseParent(scene);
    const parent = row(scene, scene.parentId);
    await expect(parent.locator(".session-row__subtitle")).toHaveCount(0);
    const before = (await box(parent)).height;
    const subtitle = parent.locator(".session-row__subtitle");
    await setChildStatus(scene, "running", "child-run");
    await expect(subtitle).toHaveCount(1);
    await expect(subtitle).toHaveText("1 helper");
    await expect(parent.locator(".session-row__running-workers")).toHaveText("1 helper");
    const titleBox = await box(parent.locator(".session-row__title"));
    expect((await box(subtitle)).y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - 0.5);
    expect((await box(parent)).height).toBeGreaterThan(before);
    await setChildStatus(scene, "idle", "child-run");
    await expect(parent.locator(".session-row__subtitle")).toHaveCount(0);
    await expect(parent.locator(".session-row__running-workers")).toHaveCount(0);
    expect(Math.abs((await box(parent)).height - before)).toBeLessThanOrEqual(0.5);
  } finally {
    await scene.harness.close();
  }
});

test("a pinned parent names its running workers on its project label line", async () => {
  test.setTimeout(60_000);
  const scene = await openScene("pinned");
  try {
    await listenToChild(scene);
    await collapseParent(scene);
    const parentRow = row(scene, scene.parentId);
    await parentRow.hover();
    await parentRow.getByRole("button", { name: /^Pin Lead task/ }).click();
    const pinned = scene.window
      .getByRole("region", { name: "Pinned threads" })
      .locator(`.session-row[data-session-id="${scene.parentId}"][data-session-pinned="true"]`);
    await expect(pinned).toHaveCount(1);
    await expect(pinned.getByRole("button", { name: /^Unpin Lead task/ })).toBeEnabled();
    const context = pinned.locator(".session-row__context");
    const label = (await context.textContent()) ?? "";
    expect(label).not.toBe("");
    const before = (await box(pinned)).height;
    const workers = pinned.locator(".session-row__running-workers");
    await setChildStatus(scene, "running", "child-run");
    await expect(workers).toHaveText("1 helper");
    await expect(pinned.locator(".session-row__subtitle")).toHaveText(`${label} - 1 helper`);
    expect(Math.abs((await box(workers)).y - (await box(context)).y)).toBeLessThanOrEqual(1);
    expect(Math.abs((await box(pinned)).height - before)).toBeLessThanOrEqual(0.5);
    await setChildStatus(scene, "idle", "child-run");
    await expect(pinned.locator(".session-row__running-workers")).toHaveCount(0);
    await expect(pinned.locator(".session-row__subtitle")).toHaveText(label);
  } finally {
    await scene.harness.close();
  }
});

test("a workflow row names its running subtasks on its progress line", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir("pi-child-activity-workflow-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("child-activity-workflow");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const seed = (title: string) =>
    seedNamedTextSessionFixture(agentDir, workspacePath, {
      title,
      userText: "Go",
      assistantText: "Ok",
    });
  const workflowThread = await seed("Epic workflow");
  const lead12 = await seed("Lead twelve");
  const lead14 = await seed("Lead fourteen");
  const node = (taskId: string, ordinal: number, lead: { sessionId: string }) => ({
    taskId,
    title: taskId,
    ordinal,
    waitsOn: [],
    status: "running",
    lead: { workspaceId: workspacePath, sessionId: lead.sessionId, path: workspacePath },
  });
  await writeFile(
    join(userDataDir, "workflows.json"),
    JSON.stringify({
      version: 1,
      workflows: [
        {
          id: "wf",
          workspaceId: workspacePath,
          sessionId: workflowThread.sessionId,
          projectWorkspaceId: workspacePath,
          parentTask: "TASK-1",
          parentTitle: "Epic",
          concurrency: 2,
          nodes: [node("TASK-14", 2, lead14), node("TASK-12", 1, lead12)],
        },
      ],
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  const run = (
    lead: { sessionId: string; title: string },
    status: "running" | "idle",
    id: string,
  ) => setRun(harness, workspacePath, lead.sessionId, lead.title, status, id);
  try {
    const workflowRow = row({ window } as Scene, workflowThread.sessionId);
    await expect(workflowRow).toBeVisible();
    await run(lead12, "running", "r12");
    await run(lead14, "running", "r14");
    const workers = workflowRow.locator(".session-row__running-workers");
    await expect(workers).toHaveText("TASK-12, TASK-14");
    const progress = workflowRow.getByTestId("workflow-progress");
    await expect(progress).toHaveText("0 of 2 merged - 2 running");
    expect(Math.abs((await box(workers)).y - (await box(progress)).y)).toBeLessThanOrEqual(1);
    await run(lead12, "idle", "r12");
    await expect(workers).toHaveText("TASK-14");
    await run(lead14, "idle", "r14");
    await expect(workflowRow.locator(".session-row__running-workers")).toHaveCount(0);
  } finally {
    await run(lead12, "idle", "r12").catch(() => undefined);
    await run(lead14, "idle", "r14").catch(() => undefined);
    await harness.close();
  }
});
