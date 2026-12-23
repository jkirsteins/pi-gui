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
    expect(await parentMark.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(
      mutedColor,
    );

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
