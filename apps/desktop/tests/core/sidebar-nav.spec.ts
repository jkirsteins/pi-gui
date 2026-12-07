import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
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
