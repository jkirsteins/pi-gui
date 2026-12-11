import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { desktopIpc } from "../../contracts/ipc";
import {
  chooseThreadGrouping,
  createNamedThread,
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCallArgs,
  readMainIpcCalls,
  releaseMainIpc,
  selectSession,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForMainIpcReplies,
  waitForRendererToApplyReplies,
  waitForWorkspaceByPath,
  type DesktopHarness,
  type PiAppWindow,
} from "../helpers/electron-app";

const INSTANT = { timeout: 1000 };

const proofDir = process.env.PI_APP_RESPONSIVE_PROOF_DIR;

async function captureProof(window: Page, filename: string): Promise<void> {
  if (!proofDir) return;
  await mkdir(proofDir, { recursive: true });
  await window.screenshot({ path: join(proofDir, filename) });
}

async function launchWith(workspaces: readonly string[]) {
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [...workspaces],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  return { harness, window };
}

const folderSelect = (window: Page, workspaceId: string) =>
  window.locator(`.workspace-group[data-workspace-id="${workspaceId}"] .workspace-row__select`);

const folderRow = (window: Page, workspaceId: string) =>
  window.locator(`.workspace-group[data-workspace-id="${workspaceId}"] .workspace-row`);

async function hold(harness: DesktopHarness, channels: string[], failWith?: string) {
  await slowMainIpc(harness, { channels, hold: true, failWith });
}

test("sidebar and folder toggles apply at once on every press while main is held", async () => {
  test.setTimeout(120_000);
  const project = await makeWorkspace("instant-toggles-press");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await createNamedThread(window, "Open thread");
    await chooseThreadGrouping(window, "workspace");
    const sidebar = window.locator(".sidebar");
    const folder = folderSelect(window, workspace.id);
    await hold(harness, [desktopIpc.setSidebarCollapsed, desktopIpc.setWorkspaceCollapsed]);

    await window.keyboard.press(desktopShortcut("B"));
    await expect(sidebar).toHaveCount(0, INSTANT);

    await window.keyboard.press(desktopShortcut("Shift+R"));
    await expect(sidebar).toBeVisible(INSTANT);
    await expect(window.getByRole("textbox", { name: /^Rename/ })).toBeVisible(INSTANT);
    await window.keyboard.press("Escape");

    for (const expanded of ["false", "true", "false"]) {
      await folder.click();
      await expect(folder).toHaveAttribute("aria-expanded", expanded, INSTANT);
    }

    await window.keyboard.press(desktopShortcut("B"));
    await expect(sidebar).toHaveCount(0, INSTANT);

    await captureProof(window, "instant-toggles-held-folded-hidden.png");
    const held = await getDesktopState(window);
    expect(held.sidebarCollapsed).toBe(false);
    expect(held.collapsedWorkspaceIds).toEqual([]);

    expect(await readMainIpcCallArgs(harness, desktopIpc.setSidebarCollapsed)).toEqual([
      [true],
      [false],
      [true],
    ]);
    expect(await readMainIpcCallArgs(harness, desktopIpc.setWorkspaceCollapsed)).toEqual([
      [workspace.id, true],
      [workspace.id, false],
      [workspace.id, true],
    ]);

    await releaseMainIpc(harness);
    await expect.poll(async () => (await getDesktopState(window)).sidebarCollapsed).toBe(true);
    await expect
      .poll(async () => (await getDesktopState(window)).collapsedWorkspaceIds)
      .toEqual([workspace.id]);
    expect(await readMainIpcCalls(harness, desktopIpc.setSidebarCollapsed)).toBe(3);
    expect(await readMainIpcCalls(harness, desktopIpc.setWorkspaceCollapsed)).toBe(3);
    await waitForMainIpcReplies(harness, desktopIpc.setSidebarCollapsed, 3);
    await waitForMainIpcReplies(harness, desktopIpc.setWorkspaceCollapsed, 3);
    await waitForRendererToApplyReplies(window);
    await expect(sidebar).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("the sidebar button and the narrow-window drawer apply at once while main is held", async () => {
  test.setTimeout(120_000);
  const project = await makeWorkspace("instant-toggles-drawer");
  const { harness, window } = await launchWith([project]);
  try {
    await waitForWorkspaceByPath(window, project);
    await createNamedThread(window, "Drawer thread");
    const toggle = window.getByTestId("sidebar-toggle");
    const sidebar = window.locator(".sidebar");
    const backdrop = window.getByTestId("sidebar-drawer-backdrop");
    await hold(harness, [desktopIpc.setSidebarCollapsed]);

    await toggle.click();
    await expect(sidebar).toHaveCount(0, INSTANT);
    await toggle.click();
    await expect(sidebar).toBeVisible(INSTANT);

    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(560, 760);
    });
    await expect.poll(() => window.evaluate(() => globalThis.window.innerWidth)).toBe(560);
    await expect(sidebar).toBeVisible(INSTANT);
    await expect(backdrop).toBeVisible(INSTANT);

    await window.keyboard.press("Escape");
    await expect(sidebar).toHaveCount(0, INSTANT);
    await expect(backdrop).toHaveCount(0, INSTANT);

    await toggle.click();
    await expect(sidebar).toBeVisible(INSTANT);
    await expect(backdrop).toBeVisible(INSTANT);

    await backdrop.click({ position: { x: 520, y: 380 } });
    await expect(sidebar).toHaveCount(0, INSTANT);
    await expect(backdrop).toHaveCount(0, INSTANT);

    expect((await getDesktopState(window)).sidebarCollapsed).toBe(false);
    expect(await readMainIpcCallArgs(harness, desktopIpc.setSidebarCollapsed)).toEqual([
      [true],
      [false],
      [true],
      [false],
      [true],
    ]);
    await releaseMainIpc(harness);
    await expect.poll(async () => (await getDesktopState(window)).sidebarCollapsed).toBe(true);
    expect(await readMainIpcCalls(harness, desktopIpc.setSidebarCollapsed)).toBe(5);
    await waitForMainIpcReplies(harness, desktopIpc.setSidebarCollapsed, 5);
    await waitForRendererToApplyReplies(window);
    await expect(sidebar).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("the side panel toggles at once while main is held", async () => {
  test.setTimeout(120_000);
  const project = await makeWorkspace("instant-toggles-panel");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await createNamedThread(window, "Panel thread");
    const sessionId = (await getDesktopState(window)).selectedSessionId;
    const panel = window.getByTestId("workbench");
    const panelToggle = window.getByTestId("toggle-side-panel");
    await hold(harness, [
      desktopIpc.getTaskWorkbenchTemplate,
      desktopIpc.saveTaskWorkbenchTemplate,
    ]);
    const savesBefore = await readMainIpcCalls(harness, desktopIpc.saveTaskWorkbenchTemplate);

    await window.reload();
    await expect(window.locator(".chat-header__title")).toHaveText("Panel thread");
    await waitForMainIpcCalls(harness, desktopIpc.getTaskWorkbenchTemplate, 1);
    await expect(panel).toHaveCount(0);

    await panelToggle.click();
    await expect(panel).toBeVisible(INSTANT);
    await panelToggle.click();
    await expect(panel).toHaveCount(0, INSTANT);
    await window.keyboard.press(desktopShortcut("Alt+B"));
    await expect(panel).toBeVisible(INSTANT);

    await releaseMainIpc(harness, desktopIpc.getTaskWorkbenchTemplate);
    await waitForMainIpcCalls(harness, desktopIpc.saveTaskWorkbenchTemplate, savesBefore + 1);
    await expect(panel).toBeVisible();
    await panelToggle.click();
    await expect(panel).toHaveCount(0, INSTANT);
    await waitForMainIpcCalls(harness, desktopIpc.saveTaskWorkbenchTemplate, savesBefore + 2);

    await releaseMainIpc(harness, desktopIpc.saveTaskWorkbenchTemplate);
    await expect
      .poll(() =>
        window.evaluate(
          async (target) =>
            (await (globalThis.window as PiAppWindow).piApp?.getTaskWorkbenchTemplate(target))
              ?.visibility,
          { workspaceId: workspace.id, sessionId },
        ),
      )
      .toBe("hidden");
  } finally {
    await harness.close();
  }
});

test("a state from main does not undo a pending toggle", async () => {
  test.setTimeout(120_000);
  const a = await makeWorkspace("instant-toggles-state-a");
  const b = await makeWorkspace("instant-toggles-state-b");
  const { harness, window } = await launchWith([a, b]);
  try {
    const workspaceA = await waitForWorkspaceByPath(window, a);
    await waitForWorkspaceByPath(window, b);
    await createNamedThread(window, "Folded thread", { workspaceName: "instant-toggles-state-a" });
    await createNamedThread(window, "Other thread", { workspaceName: "instant-toggles-state-b" });
    await createNamedThread(window, "Open thread", { workspaceName: "instant-toggles-state-b" });
    await chooseThreadGrouping(window, "workspace");
    await selectSession(window, "Open thread");
    const state = await getDesktopState(window);
    const rename = async (title: string, newTitle: string) => {
      const workspace = state.workspaces.find((entry) =>
        entry.sessions.some((session) => session.title === title),
      )!;
      const session = workspace.sessions.find((entry) => entry.title === title)!;
      const ref = { workspaceId: workspace.id, sessionId: session.id };
      const timestamp = new Date().toISOString();
      await emitTestSessionEvent(harness, {
        type: "sessionUpdated",
        sessionRef: ref,
        timestamp,
        snapshot: {
          ref,
          workspace: {
            workspaceId: workspace.id,
            path: workspace.path,
            displayName: workspace.name,
          },
          title: newTitle,
          status: "idle",
          updatedAt: timestamp,
        },
      });
    };
    await hold(harness, [desktopIpc.setSidebarCollapsed, desktopIpc.setWorkspaceCollapsed]);

    await folderSelect(window, workspaceA.id).click();
    await expect(folderSelect(window, workspaceA.id)).toHaveAttribute(
      "aria-expanded",
      "false",
      INSTANT,
    );
    await rename("Other thread", "Renamed while folded");
    await expect(window.locator(".sidebar")).toContainText("Renamed while folded");
    await expect(folderSelect(window, workspaceA.id)).toHaveAttribute("aria-expanded", "false");

    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0, INSTANT);
    await rename("Open thread", "Renamed while hidden");
    await expect(window.locator(".chat-header__title")).toHaveText("Renamed while hidden");
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await releaseMainIpc(harness);
  } finally {
    await harness.close();
  }
});

test("failed toggles go back and show their errors", async () => {
  test.setTimeout(120_000);
  const project = await makeWorkspace("instant-toggles-fail");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await createNamedThread(window, "Open thread");
    await chooseThreadGrouping(window, "workspace");
    const folder = folderSelect(window, workspace.id);

    await hold(harness, [desktopIpc.setWorkspaceCollapsed], "forced folder failure");
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "false", INSTANT);
    await releaseMainIpc(harness, desktopIpc.setWorkspaceCollapsed);
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    const folderAlert = folderRow(window, workspace.id).locator(
      "xpath=following-sibling::*[1][@role='alert']",
    );
    await expect(folderAlert).toContainText("forced folder failure");
    await expect(folderAlert).not.toContainText("Error invoking remote method");

    await hold(harness, [desktopIpc.setSidebarCollapsed], "forced sidebar failure");
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0, INSTANT);
    await releaseMainIpc(harness, desktopIpc.setSidebarCollapsed);
    await expect(window.locator(".sidebar")).toBeVisible();
    const windowErrors = window.getByTestId("window-action-errors");
    const alert = windowErrors.getByRole("alert");
    await expect(alert).toContainText("forced sidebar failure");
    await captureProof(window, "instant-toggles-sidebar-failure.png");
    await expect(alert).not.toContainText("Error invoking remote method");
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(windowErrors).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a failed folder fold shows its error under the row while the rename form is open", async () => {
  test.setTimeout(120_000);
  const project = await makeWorkspace("instant-toggles-rename-form");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await createNamedThread(window, "Open thread");
    await chooseThreadGrouping(window, "workspace");
    const folder = folderSelect(window, workspace.id);

    await hold(harness, [desktopIpc.setWorkspaceCollapsed], "forced folder failure");
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "false", INSTANT);
    await window.getByRole("button", { name: `Workspace actions for ${workspace.name}` }).click();
    await window.getByRole("button", { name: "Edit name", exact: true }).click();
    const renameField = window.getByRole("textbox", { name: `Rename ${workspace.name}` });
    await expect(renameField).toBeVisible();

    await releaseMainIpc(harness, desktopIpc.setWorkspaceCollapsed);
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await expect(
      folderRow(window, workspace.id).locator("xpath=following-sibling::*[1][@role='alert']"),
    ).toContainText("forced folder failure");
    await expect(renameField).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("the newest toggle values survive a restart", async () => {
  test.setTimeout(150_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("instant-toggles-restart");
  let harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [project],
    testMode: "background",
  });
  let workspaceId = "";
  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, project);
    workspaceId = workspace.id;
    await createNamedThread(window, "Kept thread");
    await chooseThreadGrouping(window, "workspace");
    await hold(harness, [
      desktopIpc.setSidebarCollapsed,
      desktopIpc.setWorkspaceCollapsed,
      desktopIpc.saveTaskWorkbenchTemplate,
    ]);
    const savesBefore = await readMainIpcCalls(harness, desktopIpc.saveTaskWorkbenchTemplate);

    await folderSelect(window, workspace.id).click();
    await expect(folderSelect(window, workspace.id)).toHaveAttribute(
      "aria-expanded",
      "false",
      INSTANT,
    );
    await window.getByTestId("toggle-side-panel").click();
    await expect(window.getByTestId("workbench")).toBeVisible(INSTANT);
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0, INSTANT);
    await waitForMainIpcCalls(harness, desktopIpc.setWorkspaceCollapsed, 1);
    await waitForMainIpcCalls(harness, desktopIpc.setSidebarCollapsed, 1);
    await waitForMainIpcCalls(harness, desktopIpc.saveTaskWorkbenchTemplate, savesBefore + 1);

    await releaseMainIpc(harness);
    await expect.poll(async () => (await getDesktopState(window)).sidebarCollapsed).toBe(true);
    await expect
      .poll(async () => (await getDesktopState(window)).collapsedWorkspaceIds)
      .toEqual([workspace.id]);
    await waitForMainIpcReplies(harness, desktopIpc.setWorkspaceCollapsed, 1);
    await waitForMainIpcReplies(harness, desktopIpc.setSidebarCollapsed, 1);
    await waitForMainIpcReplies(harness, desktopIpc.saveTaskWorkbenchTemplate, savesBefore + 1);
  } finally {
    await harness.close();
  }

  harness = await launchDesktop(userDataDir, { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, project);
    await expect(window.locator(".chat-header__title")).toHaveText("Kept thread");
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await expect(window.getByTestId("workbench")).toBeVisible();
    await window.keyboard.press(desktopShortcut("B"));
    await expect(folderSelect(window, workspaceId)).toHaveAttribute("aria-expanded", "false");
  } finally {
    await harness.close();
  }
});
