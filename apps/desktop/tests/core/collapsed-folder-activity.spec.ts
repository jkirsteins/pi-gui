import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  writeTinyPng,
} from "../helpers/electron-app";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

interface Scene {
  readonly harness: Harness;
  readonly window: Page;
  readonly workspacePath: string;
  readonly asker: SessionRef;
  readonly runner: SessionRef;
}

async function prepare(name: string, collapsed: boolean, icon = false) {
  const userDataDir = await makeUserDataDir(`pi-folder-activity-${name}-`);
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(`folder-activity-${name}`);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  if (icon) {
    await mkdir(join(workspacePath, "build"));
    await writeTinyPng(join(workspacePath, "build", "icon.png"));
  }
  const sessions = [];
  for (const title of ["Asker", "Runner", "Sleeper"]) {
    sessions.push(
      await seedNamedTextSessionFixture(agentDir, workspacePath, {
        title,
        userText: `Hello ${title}`,
        assistantText: "Hi",
      }),
    );
  }
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: sessions[2]!.sessionId,
      threadGrouping: "workspace",
      collapsedWorkspaceIds: collapsed ? [workspacePath] : [],
    }),
  );
  return { userDataDir, agentDir, workspacePath, sessions };
}

async function launch(prepared: Awaited<ReturnType<typeof prepare>>): Promise<Scene> {
  const harness = await launchDesktop(prepared.userDataDir, {
    agentDir: prepared.agentDir,
    initialWorkspaces: [prepared.workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await expect(window.locator(".workspace-row")).toBeVisible();
  const ref = (index: number): SessionRef => ({
    workspaceId: prepared.workspacePath,
    sessionId: prepared.sessions[index]!.sessionId,
  });
  return { harness, window, workspacePath: prepared.workspacePath, asker: ref(0), runner: ref(1) };
}

async function openScene(name: string, collapsed = true): Promise<Scene> {
  return launch(await prepare(name, collapsed));
}

async function enableFolderActivity(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.localStorage.setItem("pi-gui:collapsed-folder-activity", "on");
    window.dispatchEvent(new Event("pi-gui:folder-activity-change"));
  });
}

// Events sent before the app has loaded its sessions are dropped, so resend until one lands.
async function startRun(scene: Scene, runId: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await emitRunStart(scene, runId);
        const state = await getDesktopState(scene.window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === scene.runner.sessionId)?.status;
      },
      { timeout: 15_000 },
    )
    .toBe("running");
}

async function emitRunStart(scene: Scene, runId: string): Promise<void> {
  const timestamp = new Date().toISOString();
  await emitTestSessionEvent(scene.harness, {
    type: "sessionUpdated",
    sessionRef: scene.runner,
    timestamp,
    runId,
    snapshot: {
      ref: scene.runner,
      workspace: {
        workspaceId: scene.workspacePath,
        path: scene.workspacePath,
        displayName: "workspace",
      },
      title: "Runner",
      status: "running",
      updatedAt: timestamp,
      preview: "Working",
      runningRunId: runId,
    },
  });
}

async function endRun(scene: Scene, runId: string): Promise<void> {
  const timestamp = new Date().toISOString();
  const event: SessionDriverEvent = {
    type: "runCompleted",
    sessionRef: scene.runner,
    timestamp,
    runId,
    snapshot: {
      ref: scene.runner,
      workspace: {
        workspaceId: scene.workspacePath,
        path: scene.workspacePath,
        displayName: "workspace",
      },
      title: "Runner",
      status: "idle",
      updatedAt: timestamp,
      preview: "Done",
    },
  };
  await emitTestSessionEvent(scene.harness, event);
}

async function ask(scene: Scene): Promise<void> {
  await expect
    .poll(
      async () => {
        await emitTestSessionEvent(scene.harness, {
          type: "hostUiRequest",
          sessionRef: scene.asker,
          timestamp: new Date().toISOString(),
          request: {
            kind: "select",
            requestId: "which-way",
            title: "Which way should this go?",
            options: ["One", "Two"],
          },
        });
        const state = await getDesktopState(scene.window);
        const key = `${scene.asker.workspaceId}:${scene.asker.sessionId}`;
        return state.sessionExtensionUiBySession[key]?.pendingDialogs.length ?? 0;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0);
}

function folderRow(scene: Scene) {
  return scene.window.locator(
    `.workspace-group[data-workspace-id="${scene.workspacePath}"] .workspace-row`,
  );
}

function activityCount(scene: Scene) {
  return folderRow(scene).locator(".workspace-row__activity-count");
}

async function nameStyle(scene: Scene) {
  return folderRow(scene)
    .locator(".workspace-row__name")
    .evaluate((name) => {
      const style = getComputedStyle(name);
      return {
        color: style.color,
        animationName: style.animationName,
        animationIterationCount: style.animationIterationCount,
      };
    });
}

async function countPlacement(scene: Scene) {
  return folderRow(scene)
    .locator(".workspace-row__select")
    .evaluate((button) => {
      const name = button.querySelector(".workspace-row__name")!.getBoundingClientRect();
      const count = button.querySelector(".workspace-row__activity-count")!.getBoundingClientRect();
      return {
        dy: Math.abs(name.top + name.height / 2 - (count.top + count.height / 2)),
        gap: count.left - name.right,
        countRight: count.right,
        buttonRight: button.getBoundingClientRect().right,
      };
    });
}

async function warningColor(window: Page): Promise<string> {
  return window.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--status-warning)";
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
}

test("a running thread makes a collapsed folder name pulse until the run ends", async () => {
  test.setTimeout(90_000);
  const scene = await openScene("run");
  try {
    await enableFolderActivity(scene.window);
    const row = folderRow(scene);
    await expect(row).toBeVisible();
    await expect(row).not.toHaveAttribute("data-folder-running", /.*/);
    await expect(row).not.toHaveAttribute("data-folder-waiting", /.*/);
    await expect(activityCount(scene)).toHaveCount(0);
    const idle = await nameStyle(scene);

    await startRun(scene, "run-1");
    await expect(row).toHaveAttribute("data-folder-running", "true");
    await expect(row).not.toHaveAttribute("data-folder-waiting", /.*/);
    await expect(activityCount(scene)).toHaveText("1");
    const busy = await nameStyle(scene);
    expect(busy.animationName).toBe("folder-name-pulse");
    expect(busy.animationIterationCount).toBe("infinite");
    expect(busy.color).toBe(idle.color);

    await endRun(scene, "run-1");
    await expect(row).not.toHaveAttribute("data-folder-running", /.*/);
    await expect(row).not.toHaveAttribute("data-folder-waiting", /.*/);
    await expect(activityCount(scene)).toHaveCount(0);
    const after = await nameStyle(scene);
    expect(after.color).toBe(idle.color);
    expect(after.animationName).toBe(idle.animationName);
  } finally {
    await scene.harness.close();
  }
});

test("a waiting and a running thread make a collapsed folder name amber and pulsing", async () => {
  test.setTimeout(150_000);
  for (const icon of [false, true]) {
    const scene = await launch(await prepare(icon ? "both-icon" : "both", true, icon));
    try {
      if (icon) {
        await expect(folderRow(scene)).toHaveAttribute("data-project-icon", "shown");
      } else {
        await expect(scene.window.locator(".workspace-row__project-icon")).toHaveCount(0);
      }
      await enableFolderActivity(scene.window);
      await ask(scene);
      await startRun(scene, "run-1");
      const row = folderRow(scene);
      await expect(row).toHaveAttribute("data-folder-waiting", "true");
      await expect(row).toHaveAttribute("data-folder-running", "true");
      await expect(activityCount(scene)).toHaveText("2");
      const style = await nameStyle(scene);
      expect(style.color).toBe(await warningColor(scene.window));
      expect(style.animationName).toBe("folder-name-pulse");
      expect(style.animationIterationCount).toBe("infinite");
      const placement = await countPlacement(scene);
      expect(placement.dy).toBeLessThan(3);
      expect(placement.gap).toBeGreaterThanOrEqual(0);
      expect(placement.gap).toBeLessThanOrEqual(8);
      expect(placement.countRight).toBeLessThanOrEqual(placement.buttonRight);
    } finally {
      await scene.harness.close();
    }
  }
});

test("an expanded folder shows no folder activity", async () => {
  test.setTimeout(90_000);
  const scene = await openScene("expanded", false);
  try {
    await enableFolderActivity(scene.window);
    const row = folderRow(scene);
    await expect(row.locator(".workspace-row__select")).toHaveAttribute("aria-expanded", "true");
    const before = await nameStyle(scene);
    await ask(scene);
    await startRun(scene, "run-1");
    await expect(
      scene.window.locator(
        `.session-row[data-session-id="${scene.runner.sessionId}"][data-sidebar-indicator="running"]`,
      ),
    ).toBeVisible();
    await expect(row).not.toHaveAttribute("data-folder-waiting", /.*/);
    await expect(row).not.toHaveAttribute("data-folder-running", /.*/);
    await expect(activityCount(scene)).toHaveCount(0);
    const expanded = await nameStyle(scene);
    expect(expanded.color).toBe(before.color);
    expect(expanded.animationName).toBe(before.animationName);

    await row.locator(".workspace-row__select").click();
    await expect(row.locator(".workspace-row__select")).toHaveAttribute("aria-expanded", "false");
    await expect(row).toHaveAttribute("data-folder-waiting", "true");
    await expect(row).toHaveAttribute("data-folder-running", "true");
    await expect(activityCount(scene)).toHaveText("2");
  } finally {
    await scene.harness.close();
  }
});

test("with the switch off a busy collapsed folder looks as today", async () => {
  test.setTimeout(90_000);
  const scene = await openScene("off");
  try {
    const row = folderRow(scene);
    await expect(row).toBeVisible();
    const before = await nameStyle(scene);
    await startRun(scene, "run-1");
    await ask(scene);
    await enableFolderActivity(scene.window);
    await expect(row).toHaveAttribute("data-folder-waiting", "true");
    await expect(row).toHaveAttribute("data-folder-running", "true");
    await expect(activityCount(scene)).toHaveText("2");
    await scene.window.evaluate(() => {
      window.localStorage.removeItem("pi-gui:collapsed-folder-activity");
      window.dispatchEvent(new Event("pi-gui:folder-activity-change"));
    });
    await expect(row).not.toHaveAttribute("data-folder-waiting", /.*/);
    await expect(row).not.toHaveAttribute("data-folder-running", /.*/);
    await expect(activityCount(scene)).toHaveCount(0);
    const after = await nameStyle(scene);
    expect(after.color).toBe(before.color);
    expect(after.animationName).toBe(before.animationName);
  } finally {
    await scene.harness.close();
  }
});

test("reduced motion stops the folder pulse but keeps color and count", async () => {
  test.setTimeout(90_000);
  const scene = await openScene("reduced");
  try {
    await scene.window.emulateMedia({ reducedMotion: "reduce" });
    await enableFolderActivity(scene.window);
    await ask(scene);
    await startRun(scene, "run-1");
    const row = folderRow(scene);
    await expect(row).toHaveAttribute("data-folder-running", "true");
    await expect(activityCount(scene)).toHaveText("2");
    const style = await nameStyle(scene);
    expect(style.animationName).toBe("none");
    expect(style.color).toBe(await warningColor(scene.window));
  } finally {
    await scene.harness.close();
  }
});

test("the folder activity switch is off by default, turns the feature on and survives a restart", async () => {
  test.setTimeout(120_000);
  const prepared = await prepare("switch", true);
  const openSwitch = async (window: Page) => {
    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    await surface.getByRole("button", { name: "Experimental features" }).click();
    return surface.getByRole("switch", { name: "Show activity on collapsed folders" });
  };

  const first = await launch(prepared);
  try {
    await startRun(first, "run-1");
    const toggle = await openSwitch(first.window);
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await first.window.keyboard.press("Escape");
    await expect(first.window.getByTestId("settings-surface")).toBeHidden();
    await expect(folderRow(first)).toHaveAttribute("data-folder-running", "true");
    await expect(activityCount(first)).toHaveText("1");
  } finally {
    await first.harness.close();
  }

  const second = await launch(prepared);
  try {
    const toggle = await openSwitch(second.window);
    await expect(toggle).toBeChecked();
  } finally {
    await second.harness.close();
  }
});

test("searching settings for folder activity finds the experimental page", async () => {
  test.setTimeout(90_000);
  const scene = await openScene("search");
  try {
    await scene.window.keyboard.press(desktopShortcut(","));
    const surface = scene.window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    const nav = surface.getByRole("navigation", { name: "Settings sections" });
    for (const word of ["folder", "collapsed", "activity"]) {
      await surface.getByLabel("Search settings").fill(word);
      await expect(nav.getByRole("button")).toHaveText(["Experimental features"]);
    }
  } finally {
    await scene.harness.close();
  }
});
