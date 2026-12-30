import { expect, test, type Locator, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  createWorktreeThread,
  chooseThreadGrouping,
  clearSlowMainIpc,
  createNamedThread,
  expectThreadGrouping,
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCalls,
  readMainIpcReplies,
  releaseMainIpc,
  slowMainIpc,
  stubNextOpenDialog,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
  writeTinyPng,
  type DesktopHarness,
  acceptDialogs,
  acceptNextDialog,
} from "../helpers/electron-app";
import { emitCompletedEvent, emitRunningEvent } from "../helpers/notification-events";
import {
  createThread,
  selectSessionByTitle,
  setSessionVisibilityOverride,
} from "../helpers/session-event-test-helpers";
import { timeUntil } from "../helpers/shown-timing";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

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

const threadRow = (window: Page, title: string): Locator =>
  window.locator(".session-row", { hasText: title }).first();

const alertUnder = (row: Locator): Locator =>
  row.locator("xpath=following-sibling::*[1][@role='alert']");

function folderRow(window: Page, workspaceId: string): Locator {
  return window.locator(`.workspace-group[data-workspace-id="${workspaceId}"] .workspace-row`);
}

async function hold(harness: DesktopHarness, channel: string, failWith?: string) {
  await slowMainIpc(harness, { channels: [channel], hold: true, failWith });
}

async function release(harness: DesktopHarness, channel: string) {
  await releaseMainIpc(harness, channel);
}

async function selectFolder(window: Page, workspaceId: string) {
  await folderRow(window, workspaceId).locator(".workspace-row__name").click();
  await expect
    .poll(async () => (await getDesktopState(window)).selectedWorkspaceId)
    .toBe(workspaceId);
}

async function openThreadMenu(row: Locator) {
  await row.click({ button: "right" });
  return row.getByRole("menu");
}

async function stateThread(window: Page, title: string) {
  const state = await getDesktopState(window);
  return state.workspaces.flatMap((workspace) => workspace.sessions).find((s) => s.title === title);
}

test("an archived thread leaves the sidebar at once", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-archive")]);
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Archive me");
    await hold(harness, desktopIpc.archiveSession);

    const row = threadRow(window, "Archive me");
    await row.hover();
    acceptNextDialog(window);
    await row.getByLabel("Archive Archive me").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);

    await expect(window.locator(".session-row", { hasText: "Archive me" })).toHaveCount(0);
    await expect(window.locator(".session-row--active")).toContainText("Keep me");
    await expect(window.locator(".chat-header__title")).toHaveText("Keep me");
    await window.waitForTimeout(400);
    await expect(window.getByRole("status", { name: /^Archiving/ })).toHaveCount(0);

    await release(harness, desktopIpc.archiveSession);
    await expect
      .poll(async () => (await stateThread(window, "Archive me"))?.archivedAt)
      .toBeTruthy();
    await window.locator(".archived-thread-group__toggle").click();
    await expect(
      window.locator(".session-list--archived .session-row", { hasText: "Archive me" }),
    ).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("a forced archive failure shows the error under the thread row", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-archive-fail")]);
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Archive me");
    await hold(harness, desktopIpc.archiveSession, "forced archive failure");

    const row = threadRow(window, "Archive me");
    await row.hover();
    acceptNextDialog(window);
    await row.getByLabel("Archive Archive me").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);
    await release(harness, desktopIpc.archiveSession);

    const alert = alertUnder(row);
    await expect(alert).toContainText("forced archive failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    await captureProof(window, "inline-alert.png");
    expect((await stateThread(window, "Archive me"))?.archivedAt).toBeUndefined();

    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(alertUnder(row)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a pinned thread moves to Pinned at once", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-pin")]);
  try {
    await createNamedThread(window, "Pin me");
    await hold(harness, desktopIpc.setSessionPinned);

    const row = threadRow(window, "Pin me");
    await row.hover();
    await row.getByLabel("Pin Pin me").click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);

    const pinned = window.getByRole("region", { name: "Pinned threads" });
    await expect(pinned.locator(".session-row", { hasText: "Pin me" })).toBeVisible();
    const pinButton = pinned.getByRole("button", { name: /^Unpin Pin me/ });
    await expect(pinButton).toHaveAttribute("aria-pressed", "true");
    await expect(pinButton).toBeDisabled();
    expect((await stateThread(window, "Pin me"))?.pinnedAt).toBeUndefined();

    await release(harness, desktopIpc.setSessionPinned);
    await expect.poll(async () => (await stateThread(window, "Pin me"))?.pinnedAt).toBeTruthy();
    const settledRow = pinned.locator(".session-row", { hasText: "Pin me" });
    await expect(settledRow).not.toHaveAttribute("aria-busy", "true");
    await expect(pinButton).toBeEnabled();
    await expect(pinButton).toHaveAttribute("aria-pressed", "true");
    await expect(settledRow).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("an unpinned thread leaves Pinned at once", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-unpin")]);
  try {
    await createNamedThread(window, "Unpin me");
    const pinned = window.getByRole("region", { name: "Pinned threads" });
    await threadRow(window, "Unpin me").hover();
    await threadRow(window, "Unpin me").getByLabel("Pin Unpin me").click();
    await expect(pinned.locator(".session-row", { hasText: "Unpin me" })).toBeVisible();
    await expect.poll(async () => (await stateThread(window, "Unpin me"))?.pinnedAt).toBeTruthy();

    await hold(harness, desktopIpc.setSessionPinned);
    const pinnedRow = pinned.locator(".session-row", { hasText: "Unpin me" });
    await pinnedRow.hover();
    await pinnedRow.getByRole("button", { name: /^Unpin Unpin me/ }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);

    await expect(pinned).toHaveCount(0);
    const row = threadRow(window, "Unpin me");
    const pinButton = row.getByRole("button", { name: /^Pin Unpin me/ });
    await expect(pinButton).toHaveAttribute("aria-pressed", "false");
    await expect(pinButton).toBeDisabled();
    await expect(row.getByRole("status", { name: /^Unpinning/ })).toBeVisible();

    await release(harness, desktopIpc.setSessionPinned);
    await expect
      .poll(async () => (await stateThread(window, "Unpin me"))?.pinnedAt)
      .toBeUndefined();
    await expect(row).not.toHaveAttribute("aria-busy", "true");
    await expect(pinButton).toBeEnabled();
    await expect(pinButton).toHaveAttribute("aria-pressed", "false");
    await expect(pinned).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a failed pin goes back and shows the error", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-pin-fail")]);
  try {
    await createNamedThread(window, "Pin me");
    await hold(harness, desktopIpc.setSessionPinned, "forced pin failure");

    const row = threadRow(window, "Pin me");
    await row.hover();
    await row.getByLabel("Pin Pin me").click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);
    const pinned = window.getByRole("region", { name: "Pinned threads" });
    await expect(pinned.locator(".session-row", { hasText: "Pin me" })).toBeVisible();

    await release(harness, desktopIpc.setSessionPinned);
    await expect(pinned).toHaveCount(0);
    await expect(alertUnder(threadRow(window, "Pin me"))).toContainText("forced pin failure");
  } finally {
    await harness.close();
  }
});

async function renameThread(window: Page, from: string, to: string) {
  const row = threadRow(window, from);
  const menu = await openThreadMenu(row);
  await menu.getByRole("button", { name: "Rename thread" }).click();
  const input = window.getByRole("textbox", { name: `Rename thread ${from}` });
  await input.fill(to);
  await input.press("Enter");
}

test("a renamed thread keeps its new title when a newer state arrives", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-rename")]);
  try {
    await createNamedThread(window, "Old title");
    await hold(harness, desktopIpc.renameSession);
    await renameThread(window, "Old title", "Renamed while slow");
    await waitForMainIpcCalls(harness, desktopIpc.renameSession, 1);
    await expect(threadRow(window, "Renamed while slow")).toBeVisible();

    await chooseThreadGrouping(window, "workspace");
    await expect(threadRow(window, "Renamed while slow")).toBeVisible();
    expect(await stateThread(window, "Old title")).toBeDefined();

    await release(harness, desktopIpc.renameSession);
    await expect
      .poll(async () => Boolean(await stateThread(window, "Renamed while slow")))
      .toBe(true);
    await expect(threadRow(window, "Renamed while slow")).toBeVisible();
    await expect(window.getByRole("status", { name: /^Renaming/ })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a failed thread rename restores the old title", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-rename-fail")]);
  try {
    await createNamedThread(window, "Old title");
    await hold(harness, desktopIpc.renameSession, "forced rename failure");
    await renameThread(window, "Old title", "New title");
    await waitForMainIpcCalls(harness, desktopIpc.renameSession, 1);
    await expect(threadRow(window, "New title")).toBeVisible();

    await release(harness, desktopIpc.renameSession);
    const row = threadRow(window, "Old title");
    await expect(row).toBeVisible();
    await expect(window.locator(".session-row", { hasText: "New title" })).toHaveCount(0);
    await expect(alertUnder(row)).toContainText("forced rename failure");
  } finally {
    await harness.close();
  }
});

async function archiveRestoreMe(window: Page) {
  await createNamedThread(window, "Restore me");
  await createNamedThread(window, "Current");
  const row = threadRow(window, "Restore me");
  await row.hover();
  acceptNextDialog(window);
  await row.getByLabel("Archive Restore me").click();
  await window.locator(".archived-thread-group__toggle").click();
  return window.locator(".session-list--archived .session-row", { hasText: "Restore me" });
}

test("a restored thread is listed at once", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-restore")]);
  try {
    const archivedRow = await archiveRestoreMe(window);
    await hold(harness, desktopIpc.unarchiveSession);
    await archivedRow.hover();
    await archivedRow.getByLabel(/^Restore Restore me/).click();
    await waitForMainIpcCalls(harness, desktopIpc.unarchiveSession, 1);

    await expect(
      window.locator(".session-row:not(.session-list--archived .session-row)", {
        hasText: "Restore me",
      }),
    ).toHaveCount(1);
    await expect(archivedRow).toHaveCount(0);
    await window.waitForTimeout(400);
    await expect(window.getByRole("status", { name: /^Restoring/ })).toHaveCount(0);

    await release(harness, desktopIpc.unarchiveSession);
    await expect
      .poll(async () => (await stateThread(window, "Restore me"))?.archivedAt)
      .toBeUndefined();
    await expect(
      window.locator(".session-row:not(.session-list--archived .session-row)", {
        hasText: "Restore me",
      }),
    ).toHaveCount(1);
  } finally {
    await harness.close();
  }
});

test("a failed restore goes back to archived with the error", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-restore-fail")]);
  try {
    const archivedRow = await archiveRestoreMe(window);
    await hold(harness, desktopIpc.unarchiveSession, "forced restore failure");
    await archivedRow.hover();
    await archivedRow.getByLabel(/^Restore Restore me/).click();
    await waitForMainIpcCalls(harness, desktopIpc.unarchiveSession, 1);
    await release(harness, desktopIpc.unarchiveSession);

    await expect(archivedRow).toHaveCount(1);
    await expect(
      window.locator(".session-row:not(.session-list--archived .session-row)", {
        hasText: "Restore me",
      }),
    ).toHaveCount(0);
    await expect(alertUnder(archivedRow)).toContainText("forced restore failure");
    expect((await stateThread(window, "Restore me"))?.archivedAt).toBeTruthy();
  } finally {
    await harness.close();
  }
});

async function makeUnreadThread(harness: DesktopHarness, window: Page, title: string) {
  const unread = await createThread(window, title);
  await setSessionVisibilityOverride(harness, "active");
  await selectSessionByTitle(window, title);
  return async () => {
    const runId = await emitRunningEvent(harness, unread, title);
    await emitCompletedEvent(harness, unread, title, runId);
    await expect(threadRow(window, title)).toHaveAttribute("data-sidebar-indicator", "unseen");
  };
}

test("a thread marked as read shows as read at once", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-mark-read")]);
  try {
    await createNamedThread(window, "Current");
    const finishRun = await makeUnreadThread(harness, window, "Unread thread");
    await selectSessionByTitle(window, "Current");
    await finishRun();
    const unreadRow = threadRow(window, "Unread thread");

    await hold(harness, desktopIpc.markSessionRead);
    const menu = await openThreadMenu(unreadRow);
    const shown = await timeUntil(window, [
      {
        selector: '.session-row[data-sidebar-indicator="unseen"]',
        text: "Unread thread",
        count: 0,
      },
    ]);
    await menu.getByRole("button", { name: "Mark as read" }).click();
    await waitForMainIpcCalls(harness, desktopIpc.markSessionRead, 1);
    expect(await shown()).toBeLessThan(150);
    await expect(unreadRow).toHaveAttribute("data-sidebar-indicator", "none");
    await window.waitForTimeout(400);
    await expect(unreadRow.getByRole("status", { name: /^Marking as read/ })).toHaveCount(0);

    await release(harness, desktopIpc.markSessionRead);
    await expect
      .poll(async () => (await stateThread(window, "Unread thread"))?.hasUnseenUpdate)
      .toBeFalsy();
    await expect(unreadRow).toHaveAttribute("data-sidebar-indicator", "none");
  } finally {
    await harness.close();
  }
});

test("renaming with the sidebar hidden opens the sidebar for the rename", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-sidebar-rename")]);
  try {
    await createNamedThread(window, "Hidden sidebar thread");
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0);

    await window.keyboard.press(desktopShortcut("Shift+R"));
    const input = window.getByRole("textbox", { name: "Rename thread Hidden sidebar thread" });
    await expect(input).toBeVisible();
    await input.fill("Renamed from shortcut");
    await input.press("Enter");
    await expect(threadRow(window, "Renamed from shortcut")).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("the header shows progress and errors for the open thread", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-header")]);
  try {
    await createNamedThread(window, "Header thread");
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await hold(harness, desktopIpc.setSessionPinned, "forced header pin failure");

    await window.getByRole("button", { name: "Thread actions" }).click();
    await window.getByRole("button", { name: "Pin thread" }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);

    const headerControl = window.locator(".chat-header__menu-wrap");
    const headerButton = headerControl.getByRole("button", { name: "Thread actions" });
    await expect(headerButton).toHaveAttribute("aria-busy", "true");
    await expect(headerControl.getByRole("status", { name: /^Pinning/ })).toBeVisible();

    await release(harness, desktopIpc.setSessionPinned);
    const underHeader = window
      .getByTestId("topbar")
      .locator("xpath=following-sibling::*[1][@data-testid='header-action-errors']");
    await expect(underHeader.getByRole("alert")).toContainText("forced header pin failure");
    await expect(headerButton).not.toHaveAttribute("aria-busy", "true");
  } finally {
    await harness.close();
  }
});

async function openFolderMenu(window: Page, name: string) {
  await window.getByRole("button", { name: `Workspace actions for ${name}` }).click();
  return window.locator(".workspace-menu").last();
}

test("a pending project action is disabled in its menu", async () => {
  test.setTimeout(90_000);
  const project = await makeGitWorkspace("responsive-menu");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await chooseThreadGrouping(window, "workspace");
    await hold(harness, desktopIpc.detectWorkspaceIcon);

    const menu = await openFolderMenu(window, workspace.name);
    await menu.getByRole("button", { name: "Detect icon again" }).click();
    await waitForMainIpcCalls(harness, desktopIpc.detectWorkspaceIcon, 1);

    const reopened = await openFolderMenu(window, workspace.name);
    await expect(reopened.getByRole("button", { name: "Detect icon again" })).toBeDisabled();
    await window.keyboard.press("Escape");

    await release(harness, desktopIpc.detectWorkspaceIcon);
    await expect(window.getByRole("status", { name: /^Detecting icon/ })).toHaveCount(0);
    expect(await readMainIpcCalls(harness, desktopIpc.detectWorkspaceIcon)).toBe(1);
    const next = await openFolderMenu(window, workspace.name);
    await expect(next.getByRole("button", { name: "Detect icon again" })).toBeEnabled();
  } finally {
    await harness.close();
  }
});

test("a renamed project shows its new name at once and a failure restores it", async () => {
  test.setTimeout(90_000);
  const project = await makeWorkspace("responsive-project-rename");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await chooseThreadGrouping(window, "workspace");
    const row = folderRow(window, workspace.id);

    const rename = async (from: string, to: string) => {
      const menu = await openFolderMenu(window, from);
      await menu.getByRole("button", { name: "Edit name" }).click();
      const input = window.getByRole("textbox", { name: `Rename ${from}` });
      await input.fill(to);
      await input.press("Enter");
    };

    await hold(harness, desktopIpc.renameWorkspace);
    await rename(workspace.name, "Project renamed while slow");
    await waitForMainIpcCalls(harness, desktopIpc.renameWorkspace, 1);
    await expect(row.locator(".workspace-row__name")).toHaveText("Project renamed while slow");
    await release(harness, desktopIpc.renameWorkspace);
    await expect(window.getByRole("status", { name: /^Renaming/ })).toHaveCount(0);
    await expect(row.locator(".workspace-row__name")).toHaveText("Project renamed while slow");

    await hold(harness, desktopIpc.renameWorkspace, "forced project rename failure");
    await rename("Project renamed while slow", "Never saved");
    await waitForMainIpcCalls(harness, desktopIpc.renameWorkspace, 2);
    await expect(row.locator(".workspace-row__name")).toHaveText("Never saved");
    await release(harness, desktopIpc.renameWorkspace);
    await expect(row.locator(".workspace-row__name")).toHaveText("Project renamed while slow");
    await expect(alertUnder(row)).toContainText("forced project rename failure");
  } finally {
    await harness.close();
  }
});

test("project actions show progress on the folder row", async () => {
  test.setTimeout(180_000);
  const project = await makeGitWorkspace("responsive-project-actions");
  await mkdir(join(project, "build"), { recursive: true });
  await writeTinyPng(join(project, "build", "icon.png"));
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await chooseThreadGrouping(window, "workspace");
    const row = folderRow(window, workspace.id);
    await expect(row.locator(".workspace-row__project-icon")).toBeVisible({ timeout: 15_000 });

    const choose = async (name: string, item: string) => {
      const menu = await openFolderMenu(window, name);
      await menu.getByRole("button", { name: item, exact: true }).click();
    };
    const holdAndCheck = async (
      channel: string,
      target: Locator,
      status: RegExp,
      start: () => Promise<void>,
    ) => {
      await hold(harness, channel);
      await start();
      await waitForMainIpcCalls(harness, channel, 1);
      await expect(target.getByRole("status", { name: status })).toBeVisible();
      await release(harness, channel);
      await expect(window.getByRole("status", { name: status })).toHaveCount(0);
    };

    await holdAndCheck(desktopIpc.hideWorkspaceIcon, row, /^Hiding icon/, () =>
      choose(workspace.name, "Hide icon"),
    );
    await expect(row.locator(".workspace-row__project-icon")).toHaveCount(0);

    await holdAndCheck(desktopIpc.detectWorkspaceIcon, row, /^Detecting icon/, () =>
      choose(workspace.name, "Detect icon again"),
    );
    await expect(row.locator(".workspace-row__project-icon")).toBeVisible({ timeout: 15_000 });

    const worktreeWorkspace = await createWorktreeThread(window, workspace);
    window.on("dialog", (dialog) => {
      dialog.accept().catch(() => undefined);
    });

    const shownList = async () => ({
      folders: await window.locator(".workspace-row__name").allTextContents(),
      selected: await window.locator(".session-row--active").allTextContents(),
      title: await window.locator(".chat-header__title").allTextContents(),
    });
    const removeAtOnce = async (
      channel: string,
      folder: Locator,
      folderId: string,
      choose: () => Promise<void>,
    ) => {
      await hold(harness, channel);
      const shown = await timeUntil(window, [
        { selector: `.workspace-group[data-workspace-id="${folderId}"] .workspace-row`, count: 0 },
      ]);
      await choose();
      expect(await shown()).toBeLessThan(150);
      await waitForMainIpcCalls(harness, channel, 1);
      await window.waitForTimeout(400);
      await expect(window.getByRole("status", { name: /^Removing/ })).toHaveCount(0);
      await expect(folder).toHaveCount(0);
      const before = await shownList();
      await release(harness, channel);
      await expect.poll(() => readMainIpcReplies(harness, channel)).toBe(1);
      await window.waitForTimeout(400);
      expect(await shownList()).toEqual(before);
    };

    // A linked worktree gets its own folder row only once its project is gone.
    const worktreeRow = folderRow(window, worktreeWorkspace.id);
    const projectMenu = await openFolderMenu(window, workspace.name);
    await removeAtOnce(desktopIpc.removeWorkspace, row, workspace.id, () =>
      projectMenu.getByRole("button", { name: "Remove", exact: true }).click(),
    );
    await expect(worktreeRow).toBeVisible();

    const worktreeMenu = await openFolderMenu(window, worktreeWorkspace.name);
    await removeAtOnce(desktopIpc.removeWorktree, worktreeRow, worktreeWorkspace.id, () =>
      worktreeMenu.getByRole("button", { name: "Remove worktree", exact: true }).click(),
    );
    await expect(window.getByRole("alert")).toHaveCount(0);
    expect(
      (await getDesktopState(window)).workspaces.some(
        (entry) => entry.path === worktreeWorkspace.path,
      ),
    ).toBe(false);
    await expect(stat(worktreeWorkspace.path)).rejects.toThrow();
  } finally {
    await harness.close();
  }
});

/** A project whose `quick` script ends at once and whose `serve` script keeps running. */
async function makeScriptWorkspace(name: string) {
  const project = await makeWorkspace(name);
  await writeFile(
    join(project, "package.json"),
    JSON.stringify({
      scripts: { quick: "node -e 0", serve: 'node -e "setInterval(()=>{},1000)"' },
    }),
  );
  return project;
}

async function startRun(window: Page, workspaceId: string, script: string) {
  await window.evaluate(
    async ([id, scriptId]) => {
      await globalThis.window.piApp!.startScriptRun(id!, scriptId!);
    },
    [workspaceId, `root:${script}`],
  );
  const run = async () =>
    (await getDesktopState(window)).scriptRuns.find((entry) => entry.scriptName === script);
  await expect
    .poll(async () => (await run())?.state, { timeout: 30_000 })
    .toBe(script === "serve" ? "running" : "succeeded");
  return (await run())!.id;
}

function runRows(window: Page, runId: string) {
  const row = window.locator(`[data-testid="run-row"][data-run-id="${runId}"]`);
  return {
    row,
    archived: window.locator(`.session-list--archived [data-run-id="${runId}"]`),
    all: `[data-testid="run-row"][data-run-id="${runId}"]`,
    inArchive: `.session-list--archived [data-run-id="${runId}"]`,
  };
}

/** Archives a thread so the project has an open Archived section for runs to move to. */
async function openArchivedSection(window: Page) {
  await createNamedThread(window, "Parked");
  const row = threadRow(window, "Parked");
  await row.hover();
  acceptNextDialog(window);
  await row.getByLabel("Archive Parked").click();
  await window.locator(".archived-thread-group__toggle").click();
  await expect(window.locator(".session-list--archived")).toBeVisible();
}

async function clickRunAction(row: Locator, label: "Archive" | "Restore" | "Stop") {
  await row.scrollIntoViewIfNeeded();
  await row.hover();
  await row.getByRole("button", { name: new RegExp(`^${label} `) }).click();
}

test("a held archive and restore of a run move its row at once", async () => {
  test.setTimeout(150_000);
  const project = await makeScriptWorkspace("responsive-run-archive");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await chooseThreadGrouping(window, "workspace");
    await createNamedThread(window, "Current");
    await openArchivedSection(window);
    const run = runRows(window, await startRun(window, workspace.id, "quick"));
    await expect(run.row).toHaveCount(1);

    const move = async (label: "Archive" | "Restore", archived: boolean) => {
      await hold(harness, desktopIpc.setScriptRunArchived);
      await run.row.hover();
      const shown = await timeUntil(window, [
        { selector: run.all, count: 1 },
        { selector: run.inArchive, count: archived ? 1 : 0 },
      ]);
      await clickRunAction(run.row, label);
      expect(await shown()).toBeLessThan(150);
      await window.waitForTimeout(400);
      await expect(run.row.getByRole("status", { name: /^(Archiving|Restoring)/ })).toHaveCount(0);
      await release(harness, desktopIpc.setScriptRunArchived);
      await expect
        .poll(async () =>
          Boolean(
            (await getDesktopState(window)).scriptRuns.find((entry) => entry.scriptName === "quick")
              ?.archivedAt,
          ),
        )
        .toBe(archived);
      await expect(run.row).toHaveCount(1);
      await expect(run.archived).toHaveCount(archived ? 1 : 0);
    };

    await move("Archive", true);
    await move("Restore", false);
  } finally {
    await harness.close();
  }
});

test("failed list and project actions restore the row and show the error", async () => {
  test.setTimeout(240_000);
  const first = await makeScriptWorkspace("responsive-fail-first");
  const second = await makeWorkspace("responsive-fail-second");
  const orphaned = await makeGitWorkspace("responsive-fail-orphan");
  const { harness, window } = await launchWith([first, second, orphaned]);
  try {
    const firstProject = await waitForWorkspaceByPath(window, first);
    const secondProject = await waitForWorkspaceByPath(window, second);
    const orphanedProject = await waitForWorkspaceByPath(window, orphaned);
    await chooseThreadGrouping(window, "workspace");
    const worktree = await createWorktreeThread(window, orphanedProject);
    await window.evaluate(async (id) => {
      await globalThis.window.piApp!.removeWorkspace(id);
    }, orphanedProject.id);
    const worktreeRow = folderRow(window, worktree.id);
    await expect(worktreeRow).toBeVisible();

    await selectFolder(window, firstProject.id);
    await createNamedThread(window, "Current");
    const finishRun = await makeUnreadThread(harness, window, "Unread thread");
    await openArchivedSection(window);
    const ended = runRows(window, await startRun(window, firstProject.id, "quick"));
    const running = runRows(window, await startRun(window, firstProject.id, "serve"));
    await selectFolder(window, secondProject.id);
    await createNamedThread(window, "Second thread");
    await finishRun();
    const selected = window.locator(".chat-header__title");
    await expect(selected).toHaveText("Second thread");
    const unreadRow = threadRow(window, "Unread thread");
    window.on("dialog", (dialog) => {
      dialog.accept().catch(() => undefined);
    });

    const failing = async (
      channel: string,
      failure: string,
      start: () => Promise<void>,
      early: () => Promise<void>,
      row: Locator,
      restored: () => Promise<void>,
    ) => {
      await hold(harness, channel, failure);
      await start();
      await waitForMainIpcCalls(harness, channel, 1);
      await early();
      await release(harness, channel);
      await restored();
      await expect(alertUnder(row)).toContainText(failure);
    };

    await failing(
      desktopIpc.markSessionRead,
      "forced mark read failure",
      async () => {
        const menu = await openThreadMenu(unreadRow);
        await menu.getByRole("button", { name: "Mark as read" }).click();
      },
      () => expect(unreadRow).toHaveAttribute("data-sidebar-indicator", "none"),
      unreadRow,
      () => expect(unreadRow).toHaveAttribute("data-sidebar-indicator", "unseen"),
    );

    await failing(
      desktopIpc.setScriptRunArchived,
      "forced archive failure",
      () => clickRunAction(ended.row, "Archive"),
      () => expect(ended.archived).toHaveCount(1),
      ended.row,
      async () => {
        await expect(ended.archived).toHaveCount(0);
        await expect(ended.row).toHaveCount(1);
      },
    );

    const secondRow = folderRow(window, secondProject.id);
    await failing(
      desktopIpc.removeWorkspace,
      "forced remove project failure",
      async () => {
        const menu = await openFolderMenu(window, secondProject.name);
        await menu.getByRole("button", { name: "Remove", exact: true }).click();
      },
      async () => {
        await expect(secondRow).toHaveCount(0);
        await expect(selected).not.toHaveText("Second thread");
      },
      secondRow,
      async () => {
        await expect(secondRow).toBeVisible();
        await expect(selected).toHaveText("Second thread");
      },
    );

    await failing(
      desktopIpc.removeWorktree,
      "forced remove worktree failure",
      async () => {
        const menu = await openFolderMenu(window, worktree.name);
        await menu.getByRole("button", { name: "Remove worktree", exact: true }).click();
      },
      () => expect(worktreeRow).toHaveCount(0),
      worktreeRow,
      () => expect(worktreeRow).toBeVisible(),
    );

    await clearSlowMainIpc(harness);
    await clickRunAction(ended.row, "Archive");
    await expect(ended.archived).toHaveCount(1);
    await expect
      .poll(async () =>
        Boolean(
          (await getDesktopState(window)).scriptRuns.find((entry) => entry.scriptName === "quick")
            ?.archivedAt,
        ),
      )
      .toBe(true);
    await failing(
      desktopIpc.setScriptRunArchived,
      "forced restore failure",
      () => clickRunAction(ended.row, "Restore"),
      async () => {
        await expect(ended.row).toHaveCount(1);
        await expect(ended.archived).toHaveCount(0);
      },
      ended.row,
      () => expect(ended.archived).toHaveCount(1),
    );

    await failing(
      desktopIpc.stopScriptRun,
      "forced stop failure",
      () => clickRunAction(running.row, "Stop"),
      () => expect(running.row).toHaveAttribute("data-run-state", "running"),
      running.row,
      () => expect(running.row).toHaveAttribute("data-run-state", "running"),
    );
  } finally {
    // The kept running script makes quitting ask first.
    await harness.electronApp
      .evaluate(({ dialog }) => {
        dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as never;
      })
      .catch(() => undefined);
    await harness.close();
  }
});

test("grouping and open folder show progress on their controls and run once", async () => {
  test.setTimeout(90_000);
  const first = await makeWorkspace("responsive-controls-first");
  const second = await makeWorkspace("responsive-controls-second");
  const { harness, window } = await launchWith([first]);
  try {
    const firstWorkspace = await waitForWorkspaceByPath(window, first);
    await createNamedThread(window, "Grouped thread");
    const before = (await getDesktopState(window)).threadGrouping;
    const target = before === "time" ? "workspace" : "time";
    const timeSections = window.locator(".recency-thread-group");
    const groupedThread =
      target === "workspace"
        ? window.locator(
            `.workspace-group[data-workspace-id="${firstWorkspace.id}"] .session-row`,
            {
              hasText: "Grouped thread",
            },
          )
        : timeSections.locator(".session-row", { hasText: "Grouped thread" });

    const threadsControls = window.locator(".section__head .section__tools");
    await hold(harness, desktopIpc.setThreadGrouping);
    await window.getByRole("button", { name: "Customize Sidebar" }).click();
    await window.getByRole("menuitem", { name: "Grouping" }).click();
    await window
      .getByRole("menuitemradio", { name: target === "time" ? "Time" : "Workspace", exact: true })
      .click();
    await waitForMainIpcCalls(harness, desktopIpc.setThreadGrouping, 1);
    if (target === "time") {
      await expect(timeSections.first()).toBeVisible({ timeout: 1000 });
    } else {
      await expect(timeSections).toHaveCount(0, { timeout: 1000 });
    }
    await expect(groupedThread).toBeVisible({ timeout: 1000 });
    await expect(threadsControls.getByRole("button", { name: "Customize Sidebar" })).toBeDisabled();
    await expect(threadsControls.getByRole("status", { name: /^Changing grouping/ })).toBeVisible();
    await release(harness, desktopIpc.setThreadGrouping);
    await expect.poll(async () => (await getDesktopState(window)).threadGrouping).toBe(target);
    await expect(threadsControls.getByRole("status", { name: /^Changing grouping/ })).toHaveCount(
      0,
    );
    await expect(threadsControls.getByRole("button", { name: "Customize Sidebar" })).toBeEnabled();
    await expectThreadGrouping(window, target);

    await hold(harness, desktopIpc.pickWorkspace);
    await stubNextOpenDialog(harness, [second]);
    const openFolder = threadsControls.getByRole("button", { name: "Open folder", exact: true });
    await openFolder.click();
    await waitForMainIpcCalls(harness, desktopIpc.pickWorkspace, 1);
    await expect(openFolder).toBeDisabled();
    await openFolder.click({ force: true });
    await expect(threadsControls.getByRole("status", { name: /^Opening folder/ })).toBeVisible();
    expect(await readMainIpcCalls(harness, desktopIpc.pickWorkspace)).toBe(1);

    await release(harness, desktopIpc.pickWorkspace);
    await waitForWorkspaceByPath(window, second);
    await expect(threadsControls.getByRole("status", { name: /^Opening folder/ })).toHaveCount(0);
    await expect(openFolder).toBeEnabled();
    await expect(window.getByTestId("workspace-list")).toContainText("responsive-controls-second");
    expect((await getDesktopState(window)).threadGrouping).toBe(target);
    await expect(groupedThread).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("a failed grouping change goes back and shows the error", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-grouping-fail")]);
  try {
    await createNamedThread(window, "Grouped thread");
    await chooseThreadGrouping(window, "time");
    const timeSections = window.locator(".recency-thread-group");
    await expect(timeSections.first()).toBeVisible();

    await hold(harness, desktopIpc.setThreadGrouping, "forced grouping failure");
    await window.getByRole("button", { name: "Customize Sidebar" }).click();
    await window.getByRole("menuitem", { name: "Grouping" }).click();
    await window.getByRole("menuitemradio", { name: "Workspace", exact: true }).click();
    await expect(timeSections).toHaveCount(0, { timeout: 1000 });

    await release(harness, desktopIpc.setThreadGrouping);
    await expect(timeSections.first()).toBeVisible();
    await expect(
      window
        .locator(".sidebar__section .section__head")
        .locator("xpath=following-sibling::*[1][@role='alert']"),
    ).toContainText("forced grouping failure");
  } finally {
    await harness.close();
  }
});

test("open first folder shows progress and runs once", async () => {
  test.setTimeout(90_000);
  const folder = await makeWorkspace("responsive-first-folder");
  const { harness, window } = await launchWith([]);
  try {
    await expect(window.getByTestId("empty-state")).toBeVisible();
    await hold(harness, desktopIpc.pickWorkspace);
    await stubNextOpenDialog(harness, [folder]);

    const button = window.getByRole("button", { name: "Open first folder" });
    await button.click();
    await waitForMainIpcCalls(harness, desktopIpc.pickWorkspace, 1);
    await expect(button).toBeDisabled();
    await button.click({ force: true });
    await expect(
      window.getByTestId("empty-state").getByRole("status", { name: /^Opening folder/ }),
    ).toBeVisible();
    expect(await readMainIpcCalls(harness, desktopIpc.pickWorkspace)).toBe(1);

    await release(harness, desktopIpc.pickWorkspace);
    await waitForWorkspaceByPath(window, folder);
    await expect(window.getByTestId("empty-state")).toHaveCount(0);
    await expect(window.getByTestId("workspace-list")).toContainText("responsive-first-folder");
  } finally {
    await harness.close();
  }
});

test("a pending action does not hide the error of another action on the same thread", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-two-actions")]);
  try {
    await createNamedThread(window, "Busy thread");
    await createNamedThread(window, "Other thread");
    await selectSessionByTitle(window, "Busy thread");
    await hold(harness, desktopIpc.setSessionPinned, "forced pin failure");
    const row = threadRow(window, "Busy thread");
    const busyId = await row.getAttribute("data-session-id");
    await row.hover();
    await row.getByLabel("Pin Busy thread").click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);
    await release(harness, desktopIpc.setSessionPinned);
    await expect(alertUnder(threadRow(window, "Busy thread"))).toContainText("forced pin failure");

    await hold(harness, desktopIpc.renameSession);
    await renameThread(window, "Busy thread", "Busy renamed");
    await waitForMainIpcCalls(harness, desktopIpc.renameSession, 1);
    const failedRow = window.locator(`.session-row[data-session-id="${busyId}"]`);

    await expect(failedRow.getByRole("status", { name: /^Renaming/ })).toBeVisible();
    await expect(alertUnder(failedRow)).toContainText("forced pin failure");
    await expect(window.getByTestId("header-action-errors").getByRole("alert")).toContainText(
      "forced pin failure",
    );
    await release(harness, desktopIpc.renameSession);
  } finally {
    await harness.close();
  }
});

test("an unpinned thread in a collapsed folder keeps a row for its feedback", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-collapsed")]);
  try {
    await createNamedThread(window, "Unpin me");
    await createNamedThread(window, "Stays in folder");
    await chooseThreadGrouping(window, "workspace");
    const pinned = window.getByRole("region", { name: "Pinned threads" });
    const row = threadRow(window, "Unpin me");
    await row.hover();
    await row.getByLabel("Pin Unpin me").click();
    await expect(pinned.locator(".session-row", { hasText: "Unpin me" })).toBeVisible();
    await expect.poll(async () => (await stateThread(window, "Unpin me"))?.pinnedAt).toBeTruthy();

    const folderSelect = window.locator(".workspace-row__select").first();
    await folderSelect.click();
    await expect(folderSelect).toHaveAttribute("aria-expanded", "false");
    await expect(threadRow(window, "Stays in folder")).toHaveCount(0);

    await hold(harness, desktopIpc.setSessionPinned);
    const pinnedRow = pinned.locator(".session-row", { hasText: "Unpin me" });
    await pinnedRow.hover();
    await pinnedRow.getByRole("button", { name: /^Unpin Unpin me/ }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);

    await expect(pinned).toHaveCount(0);
    const feedbackRow = threadRow(window, "Unpin me");
    await expect(feedbackRow.getByRole("status", { name: /^Unpinning/ })).toBeVisible();
    await feedbackRow.hover();
    await expect(feedbackRow.getByRole("button", { name: /^Pin Unpin me/ })).toBeDisabled();
    await expect(threadRow(window, "Stays in folder")).toHaveCount(0);

    await release(harness, desktopIpc.setSessionPinned);
    await expect(threadRow(window, "Unpin me")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a failed show-sidebar request shows its error at the top of the window", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-sidebar-fail")]);
  try {
    await createNamedThread(window, "Rename me");
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await slowMainIpc(harness, {
      channels: [desktopIpc.setSidebarCollapsed],
      failWith: "forced sidebar failure",
    });

    await window.keyboard.press(desktopShortcut("Shift+R"));
    await waitForMainIpcCalls(harness, desktopIpc.setSidebarCollapsed, 1);

    const windowErrors = window.getByTestId("window-action-errors");
    await expect(windowErrors.getByRole("alert")).toContainText("forced sidebar failure");
    await expect(window.locator(".action-indicator")).toHaveCount(0);
    await windowErrors.getByRole("button", { name: "Dismiss" }).click();
    await expect(windowErrors.getByRole("alert")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("an unpinned thread beyond the history preview keeps a row for its feedback", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-preview")]);
  try {
    await createNamedThread(window, "Oldest thread");
    const oldest = threadRow(window, "Oldest thread");
    await oldest.hover();
    await oldest.getByLabel("Pin Oldest thread").click();
    await expect
      .poll(async () => (await stateThread(window, "Oldest thread"))?.pinnedAt)
      .toBeTruthy();
    for (const index of [1, 2, 3, 4, 5]) {
      await createNamedThread(window, `Newer thread ${index}`);
    }
    await chooseThreadGrouping(window, "workspace");
    const pinned = window.getByRole("region", { name: "Pinned threads" });
    await expect(pinned.locator(".session-row", { hasText: "Oldest thread" })).toBeVisible();
    await expect(window.getByRole("button", { name: /Show more/ })).toHaveCount(0);

    await hold(harness, desktopIpc.setSessionPinned);
    const pinnedRow = pinned.locator(".session-row", { hasText: "Oldest thread" });
    await pinnedRow.hover();
    await pinnedRow.getByRole("button", { name: /^Unpin Oldest thread/ }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);

    await expect(pinned).toHaveCount(0);
    const feedbackRow = threadRow(window, "Oldest thread");
    await expect(feedbackRow.getByRole("status", { name: /^Unpinning/ })).toBeVisible();

    await release(harness, desktopIpc.setSessionPinned);
    await expect(feedbackRow).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
