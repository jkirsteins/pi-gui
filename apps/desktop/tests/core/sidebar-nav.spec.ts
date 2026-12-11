import { expect, test, type Page } from "@playwright/test";
import { createBacklogFixture, launchBacklogFixture } from "../helpers/backlog-fixtures";
import {
  chooseThreadGrouping,
  createNamedThread,
  createSessionViaIpc,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openExtensionsViaPalette,
  openSkillsViaPalette,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

async function launchWithThread(name: string, title: string) {
  const userDataDir = await makeUserDataDir("pi-sidebar-nav-");
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  await createNamedThread(window, title);
  return { harness, window };
}

function sidebarThreadRow(window: Page, title: string) {
  return window.locator(".sidebar .session-row", { hasText: title });
}

function activeThreadRows(window: Page) {
  return window.locator(".sidebar .session-row--active");
}

test("sidebar shows only new thread, scheduled and settings", async () => {
  const { harness, window } = await launchWithThread("sidebar-nav-entries", "Nav entries thread");
  try {
    const sidebar = window.locator("aside.sidebar");
    const names = await sidebar
      .locator(".sidebar__top")
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.map((button) => (button.textContent ?? "").trim()).filter(Boolean),
      );
    expect(names.slice(0, 3)).toEqual(["New thread", "Scheduled", "Settings"]);
    for (const name of ["Threads", "Skills", "Extensions"]) {
      await expect(sidebar.getByRole("button", { name, exact: true })).toHaveCount(0);
    }
  } finally {
    await harness.close();
  }
});

test("skills and extensions open from settings", async () => {
  const { harness, window } = await launchWithThread("sidebar-nav-settings", "Nav settings thread");
  try {
    await window.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    await window.getByRole("button", { name: "Skills and extensions", exact: true }).click();
    await expect(window.getByTestId("skills-surface")).toBeVisible();
    await window.getByRole("tab", { name: /Extensions/ }).click();
    await expect(window.getByTestId("extensions-surface")).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("skills and extensions open from the command palette", async () => {
  const { harness, window } = await launchWithThread("sidebar-nav-palette", "Nav palette thread");
  try {
    await openSkillsViaPalette(window);
    await window.getByRole("button", { name: "Back to app", exact: true }).click();
    await openExtensionsViaPalette(window);
  } finally {
    await harness.close();
  }
});

test("clicking a thread from the scheduled view opens it", async () => {
  const title = "Nav scheduled thread";
  const { harness, window } = await launchWithThread("sidebar-nav-thread", title);
  try {
    await window.getByRole("button", { name: "Scheduled", exact: true }).click();
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();
    await sidebarThreadRow(window, title).first().click();
    await expect(window.getByTestId("scheduled-tasks-view")).toHaveCount(0);
    await expect(window.getByTestId("composer")).toBeVisible();
    const state = await getDesktopState(window);
    expect(state.activeView).toBe("threads");
    const selected = state.workspaces
      .flatMap((workspace) => workspace.sessions)
      .find((session) => session.id === state.selectedSessionId);
    expect(selected?.title).toBe(title);
  } finally {
    await harness.close();
  }
});

test("clicking new thread from the scheduled view opens the new thread view", async () => {
  const { harness, window } = await launchWithThread("sidebar-nav-new", "Nav new thread");
  try {
    await window.getByRole("button", { name: "Scheduled", exact: true }).click();
    await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();
    await window.getByRole("button", { name: "New thread", exact: true }).click();
    await expect(window.getByTestId("scheduled-tasks-view")).toHaveCount(0);
    await expect(window.getByTestId("new-thread-logo")).toBeVisible();
    expect((await getDesktopState(window)).activeView).toBe("new-thread");
  } finally {
    await harness.close();
  }
});

test("a non-thread view replaces an open thread", async () => {
  const fixture = await createBacklogFixture();
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.alpha],
  });
  try {
    await createSessionViaIpc(window, fixture.alpha, "Highlight thread");
    const row = sidebarThreadRow(window, "Highlight thread");
    const views: Array<[() => Promise<void>, string]> = [
      [
        () => window.getByRole("button", { name: "New thread", exact: true }).click(),
        "new-thread-logo",
      ],
      [
        () => window.getByRole("button", { name: "Scheduled", exact: true }).click(),
        "scheduled-tasks-view",
      ],
      [() => window.getByTestId("sidebar-backlog").click(), "backlog-view"],
    ];
    for (const [openView, testId] of views) {
      await row.locator(".session-row__select").click();
      await expect(window.getByTestId("composer")).toBeVisible();
      await expect(row).toHaveClass(/session-row--active/);
      await openView();
      await expect(window.getByTestId(testId)).toBeVisible();
      await expect(activeThreadRows(window), testId).toHaveCount(0);
    }
  } finally {
    await harness.close();
  }
});

test("the open thread row is highlighted again, in a folder group and when pinned", async () => {
  const { harness, window } = await launchWithThread("sidebar-nav-rehighlight", "Seed thread");
  try {
    await chooseThreadGrouping(window, "workspace");
    await createNamedThread(window, "Pinned thread");
    const state = await getDesktopState(window);
    const workspace = state.workspaces[0];
    const pinned = workspace.sessions.find((session) => session.title === "Pinned thread");
    expect(pinned).toBeTruthy();
    await window.evaluate(
      ({ workspaceId, sessionId }) =>
        globalThis.window.piApp.setSessionPinned({ workspaceId, sessionId }, true),
      { workspaceId: workspace.id, sessionId: pinned!.id },
    );
    await createNamedThread(window, "Folder thread");
    const rows = [
      window
        .locator(".sidebar .workspace-group .session-list--history .session-row")
        .filter({ hasText: "Folder thread" }),
      window
        .locator('.sidebar [aria-label="Pinned threads"] .session-row')
        .filter({ hasText: "Pinned thread" }),
    ];
    for (const row of rows) {
      await window.getByRole("button", { name: "Scheduled", exact: true }).click();
      await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible();
      await row.locator(".session-row__select").click();
      await expect(row).toHaveClass(/session-row--active/);
      await expect(activeThreadRows(window)).toHaveCount(1);
    }
  } finally {
    await harness.close();
  }
});
