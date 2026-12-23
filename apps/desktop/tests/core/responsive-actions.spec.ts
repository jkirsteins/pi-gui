import { expect, test, type Locator, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  chooseThreadGrouping,
  createNamedThread,
  expectThreadGrouping,
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCalls,
  releaseMainIpc,
  slowMainIpc,
  stubNextOpenDialog,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
  writeTinyPng,
  type DesktopHarness,
} from "../helpers/electron-app";
import { emitCompletedEvent, emitRunningEvent } from "../helpers/notification-events";
import {
  createThread,
  selectSessionByTitle,
  setSessionVisibilityOverride,
} from "../helpers/session-event-test-helpers";
import { mkdir, stat } from "node:fs/promises";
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

async function openThreadMenu(row: Locator) {
  await row.click({ button: "right" });
  return row.getByRole("menu");
}

async function stateThread(window: Page, title: string) {
  const state = await getDesktopState(window);
  return state.workspaces.flatMap((workspace) => workspace.sessions).find((s) => s.title === title);
}

test("a slowed archive shows progress on the thread row", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-archive")]);
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Archive me");
    await hold(harness, desktopIpc.archiveSession);

    const row = threadRow(window, "Archive me");
    await row.hover();
    window.once("dialog", (dialog) => void dialog.accept());
    await row.getByLabel("Archive Archive me").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);

    await expect(row).toHaveAttribute("aria-busy", "true");
    await expect(row.getByRole("status", { name: /^Archiving/ })).toBeVisible();
    await captureProof(window, "row-indicator.png");

    await release(harness, desktopIpc.archiveSession);
    await expect(window.getByRole("status", { name: /^Archiving/ })).toHaveCount(0);
    await window.locator(".archived-thread-group__toggle").click();
    await expect(
      window.locator(".session-list--archived .session-row", { hasText: "Archive me" }),
    ).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("archiving twice while pending calls main once", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-twice")]);
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Archive me");
    await hold(harness, desktopIpc.archiveSession);

    const row = threadRow(window, "Archive me");
    await row.hover();
    window.on("dialog", (dialog) => void dialog.accept());
    await row.getByLabel("Archive Archive me").dblclick();
    await window.keyboard.press(`${desktopShortcut("Shift+A")}`);
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);
    expect(await readMainIpcCalls(harness, desktopIpc.archiveSession)).toBe(1);

    await release(harness, desktopIpc.archiveSession);
    await expect
      .poll(async () => (await stateThread(window, "Archive me"))?.archivedAt)
      .toBeTruthy();
    expect(await readMainIpcCalls(harness, desktopIpc.archiveSession)).toBe(1);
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
    window.once("dialog", (dialog) => void dialog.accept());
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

test("restore and mark as read show progress on the thread row", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-restore")]);
  try {
    await createNamedThread(window, "Restore me");
    await createNamedThread(window, "Current");
    const row = threadRow(window, "Restore me");
    await row.hover();
    window.once("dialog", (dialog) => void dialog.accept());
    await row.getByLabel("Archive Restore me").click();
    await window.locator(".archived-thread-group__toggle").click();

    await hold(harness, desktopIpc.unarchiveSession);
    const archivedRow = window.locator(".session-list--archived .session-row", {
      hasText: "Restore me",
    });
    await archivedRow.hover();
    await archivedRow.getByLabel(/^Restore Restore me/).click();
    await waitForMainIpcCalls(harness, desktopIpc.unarchiveSession, 1);
    await expect(archivedRow.getByRole("status", { name: /^Restoring/ })).toBeVisible();
    await release(harness, desktopIpc.unarchiveSession);
    await expect(window.getByRole("status", { name: /^Restoring/ })).toHaveCount(0);
    await expect
      .poll(async () => (await stateThread(window, "Restore me"))?.archivedAt)
      .toBeUndefined();

    const unread = await createThread(window, "Unread thread");
    await setSessionVisibilityOverride(harness, "active");
    await selectSessionByTitle(window, "Unread thread");
    await selectSessionByTitle(window, "Current");
    const runId = await emitRunningEvent(harness, unread, "Unread");
    await emitCompletedEvent(harness, unread, "Unread", runId);
    const unreadRow = threadRow(window, "Unread thread");
    await expect(unreadRow).toHaveAttribute("data-sidebar-indicator", "unseen");

    await hold(harness, desktopIpc.markSessionRead);
    const menu = await openThreadMenu(unreadRow);
    await menu.getByRole("button", { name: "Mark as read" }).click();
    await waitForMainIpcCalls(harness, desktopIpc.markSessionRead, 1);
    await expect(unreadRow.getByRole("status", { name: /^Marking as read/ })).toBeVisible();
    await release(harness, desktopIpc.markSessionRead);
    await expect(window.getByRole("status", { name: /^Marking as read/ })).toHaveCount(0);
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

test("a failure main reports shows under the folder row", async () => {
  test.setTimeout(90_000);
  const project = await makeWorkspace("responsive-not-git");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await chooseThreadGrouping(window, "workspace");
    const menu = await openFolderMenu(window, workspace.name);
    await menu.getByRole("button", { name: "Create permanent worktree" }).click();

    const row = folderRow(window, workspace.id);
    const alert = alertUnder(row);
    await expect(alert).toBeVisible();
    expect(((await alert.locator(".action-error__message").textContent()) ?? "").trim()).not.toBe(
      "",
    );
    expect(Object.values((await getDesktopState(window)).worktreesByWorkspace).flat()).toHaveLength(
      0,
    );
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

    await holdAndCheck(desktopIpc.createWorktree, row, /^Creating worktree/, () =>
      choose(workspace.name, "Create permanent worktree"),
    );
    await expect
      .poll(async () => (await getDesktopState(window)).worktreesByWorkspace[workspace.id]?.length)
      .toBe(1);
    const worktree = (await getDesktopState(window)).worktreesByWorkspace[workspace.id]![0]!;
    const worktreeWorkspace = (await getDesktopState(window)).workspaces.find(
      (entry) => entry.id === worktree.linkedWorkspaceId,
    )!;
    window.on("dialog", (dialog) => {
      dialog.accept().catch(() => undefined);
    });

    // A linked worktree gets its own folder row only once its project is gone.
    await holdAndCheck(desktopIpc.removeWorkspace, row, /^Removing\.\.\./, () =>
      choose(workspace.name, "Remove"),
    );
    await expect(row).toHaveCount(0);
    const worktreeRow = folderRow(window, worktreeWorkspace.id);
    await expect(worktreeRow).toBeVisible();

    await holdAndCheck(desktopIpc.removeWorktree, worktreeRow, /^Removing worktree/, () =>
      choose(worktreeWorkspace.name, "Remove worktree"),
    );
    await expect(worktreeRow).toHaveCount(0);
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
    await row.hover();
    await row.getByLabel("Pin Busy thread").click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);
    await release(harness, desktopIpc.setSessionPinned);
    await expect(alertUnder(threadRow(window, "Busy thread"))).toContainText("forced pin failure");

    await hold(harness, desktopIpc.archiveSession);
    const failedRow = threadRow(window, "Busy thread");
    await failedRow.hover();
    window.once("dialog", (dialog) => void dialog.accept());
    await failedRow.getByLabel("Archive Busy thread").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);

    await expect(failedRow.getByRole("status", { name: /^Archiving/ })).toBeVisible();
    await expect(alertUnder(failedRow)).toContainText("forced pin failure");
    await expect(window.getByTestId("header-action-errors").getByRole("alert")).toContainText(
      "forced pin failure",
    );
    await release(harness, desktopIpc.archiveSession);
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
