import { basename } from "node:path";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcReplies,
  releaseMainIpc,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForRendererToApplyReplies,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("sidebar thread order is stable after creation and does not flicker", async () => {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ordering-test");

  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);

    // Create thread A — it should be at the top (most recent updatedAt).
    await createNamedThread(window, "Thread A", { workspaceName: basename(workspacePath) });
    const afterA = await getDesktopState(window);
    const wsAfterA = afterA.workspaces.find((w) => w.id === workspace.id)!;
    expect(wsAfterA.sessions).toHaveLength(1);

    // Small delay so thread B gets a strictly later updatedAt.
    await new Promise((r) => setTimeout(r, 50));

    // Create thread B — it should now be at the top.
    await createNamedThread(window, "Thread B", { workspaceName: basename(workspacePath) });

    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces.find((w) => w.id === workspace.id)?.sessions.length ?? 0;
      })
      .toBe(2);

    const afterB = await getDesktopState(window);
    const wsAfterB = afterB.workspaces.find((w) => w.id === workspace.id)!;
    const sessionB = wsAfterB.sessions.find((s) => s.title === "Thread B")!;
    const sessionA = wsAfterB.sessions.find((s) => s.title === "Thread A")!;

    // Thread B was created/interacted with more recently, so its updatedAt should be >= A's.
    expect(sessionB.updatedAt >= sessionA.updatedAt).toBe(true);

    // Verify sidebar renders B before A (most recent first).
    const rows = window.locator(".session-row__select");
    const titles = await rows.allTextContents();
    const bIndex = titles.findIndex((t) => t.includes("Thread B"));
    const aIndex = titles.findIndex((t) => t.includes("Thread A"));
    expect(bIndex).toBeGreaterThanOrEqual(0);
    expect(aIndex).toBeGreaterThanOrEqual(0);
    expect(bIndex).toBeLessThan(aIndex);

    // Record the updatedAt values and verify they remain stable over time.
    // This catches the bug where agent events would continuously update updatedAt.
    const snapshot1B = sessionB.updatedAt;
    const snapshot1A = sessionA.updatedAt;

    // Wait briefly and re-check — updatedAt should NOT have changed without user action.
    await new Promise((r) => setTimeout(r, 500));
    const laterState = await getDesktopState(window);
    const wsLater = laterState.workspaces.find((w) => w.id === workspace.id)!;
    const laterB = wsLater.sessions.find((s) => s.title === "Thread B")!;
    const laterA = wsLater.sessions.find((s) => s.title === "Thread A")!;
    expect(laterB.updatedAt).toBe(snapshot1B);
    expect(laterA.updatedAt).toBe(snapshot1A);

    // Verify sidebar order is unchanged.
    const laterTitles = await rows.allTextContents();
    const laterBIndex = laterTitles.findIndex((t) => t.includes("Thread B"));
    const laterAIndex = laterTitles.findIndex((t) => t.includes("Thread A"));
    expect(laterBIndex).toBeLessThan(laterAIndex);
  } finally {
    await harness.close();
  }
});

test("pinned sidebar threads stay above history, persist across relaunch, and unpin into normal ordering", async () => {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("pinned-ordering-test");
  let harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);

    await createNamedThread(window, "Thread A", { workspaceName: basename(workspacePath) });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await createNamedThread(window, "Thread B", { workspaceName: basename(workspacePath) });

    const threadARow = window.locator(".session-row", { hasText: "Thread A" });
    await threadARow.hover();
    await window.getByRole("button", { name: /Pin Thread A/ }).click();

    const pinnedSection = window.getByRole("region", { name: "Pinned threads" });
    await expect(pinnedSection).toBeVisible();
    await expect(pinnedSection.locator(".session-row__title")).toHaveText(["Thread A"]);
    await expect(pinnedSection.locator(".session-row__context")).toHaveText([
      basename(workspacePath),
    ]);

    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return Object.values(state.pinnedAtBySession).length;
      })
      .toBe(1);

    await harness.close();
    harness = await launchDesktop(userDataDir, { testMode: "background" });

    const reopenedWindow = await harness.firstWindow();
    await waitForWorkspaceByPath(reopenedWindow, workspacePath);
    const reopenedPinnedSection = reopenedWindow.getByRole("region", { name: "Pinned threads" });
    await expect(reopenedPinnedSection).toBeVisible();
    await expect(reopenedPinnedSection.locator(".session-row__title")).toHaveText(["Thread A"]);

    await reopenedPinnedSection.getByRole("button", { name: /Unpin Thread A/ }).click();
    await expect(reopenedWindow.getByRole("region", { name: "Pinned threads" })).toHaveCount(0);

    await expect
      .poll(async () => {
        const state = await getDesktopState(reopenedWindow);
        return Object.values(state.pinnedAtBySession).length;
      })
      .toBe(0);

    const rows = reopenedWindow.locator(".session-row__select");
    const titles = await rows.allTextContents();
    const bIndex = titles.findIndex((title) => title.includes("Thread B"));
    const aIndex = titles.findIndex((title) => title.includes("Thread A"));
    expect(bIndex).toBeGreaterThanOrEqual(0);
    expect(aIndex).toBeGreaterThanOrEqual(0);
    expect(bIndex).toBeLessThan(aIndex);

    const state = await getDesktopState(reopenedWindow);
    const ws = state.workspaces.find((entry) => entry.id === workspace.id);
    expect(ws?.sessions.find((session) => session.title === "Thread A")?.pinnedAt).toBeUndefined();
  } finally {
    await harness.close();
  }
});

test("pinned sidebar threads can be reordered and repinned threads return to the top", async () => {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("pinned-drag-ordering-test");
  let harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);

    await createNamedThread(window, "Thread A", { workspaceName: basename(workspacePath) });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await createNamedThread(window, "Thread B", { workspaceName: basename(workspacePath) });

    await pinThread(window, "Thread A");
    await pinThread(window, "Thread B");

    const pinnedSection = window.getByRole("region", { name: "Pinned threads" });
    await expect(pinnedSection.locator(".session-row__title")).toHaveText(["Thread B", "Thread A"]);

    await dragPinnedThreadAfter(window, pinnedSection, "Thread B", "Thread A");
    await expect(pinnedSection.locator(".session-row__title")).toHaveText(["Thread A", "Thread B"]);

    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const workspaceState = state.workspaces.find((entry) => entry.id === workspace.id);
        const threadA = workspaceState?.sessions.find((session) => session.title === "Thread A");
        const threadB = workspaceState?.sessions.find((session) => session.title === "Thread B");
        return (
          state.pinnedSessionOrder.join("\n") ===
          `${workspace.id}:${threadA?.id}\n${workspace.id}:${threadB?.id}`
        );
      })
      .toBe(true);

    await harness.close();
    harness = await launchDesktop(userDataDir, { testMode: "background" });

    const reopenedWindow = await harness.firstWindow();
    await waitForWorkspaceByPath(reopenedWindow, workspacePath);
    const reopenedPinnedSection = reopenedWindow.getByRole("region", { name: "Pinned threads" });
    await expect(reopenedPinnedSection.locator(".session-row__title")).toHaveText([
      "Thread A",
      "Thread B",
    ]);

    await reopenedPinnedSection.getByRole("button", { name: /Unpin Thread A/ }).click();
    await expect(reopenedPinnedSection.locator(".session-row__title")).toHaveText(["Thread B"]);

    const threadAHistoryRow = reopenedWindow.locator(".session-row", { hasText: "Thread A" });
    await threadAHistoryRow.hover();
    await reopenedWindow.getByRole("button", { name: /Pin Thread A/ }).click();
    await expect(reopenedPinnedSection.locator(".session-row__title")).toHaveText([
      "Thread A",
      "Thread B",
    ]);
  } finally {
    await harness.close();
  }
});

test("a held pinned reorder moves the row at once and a failure puts the old order back", async () => {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("held-pinned-reorder-test");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Thread A", { workspaceName: basename(workspacePath) });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await createNamedThread(window, "Thread B", { workspaceName: basename(workspacePath) });
    await pinThread(window, "Thread A");
    await pinThread(window, "Thread B");

    const pinnedSection = window.getByRole("region", { name: "Pinned threads" });
    const titles = pinnedSection.locator(".session-row__title");
    await expect(titles).toHaveText(["Thread B", "Thread A"]);

    await slowMainIpc(harness, {
      channels: [desktopIpc.reorderPinnedSessions],
      hold: true,
      failWith: "forced reorder failure",
    });
    await dragPinnedThreadAfter(window, pinnedSection, "Thread B", "Thread A");
    await waitForMainIpcCalls(harness, desktopIpc.reorderPinnedSessions, 1);
    await expect(titles).toHaveText(["Thread A", "Thread B"]);
    expect(await readMainIpcReplies(harness, desktopIpc.reorderPinnedSessions)).toBe(0);
    await expect(
      window
        .locator(".sidebar__section .section__head")
        .getByRole("status", { name: "Saving order..." }),
    ).toBeVisible();
    await window.evaluate(() => globalThis.window.piApp?.ping());
    await expect(titles).toHaveText(["Thread A", "Thread B"]);

    await releaseMainIpc(harness, desktopIpc.reorderPinnedSessions);
    await expect(titles).toHaveText(["Thread B", "Thread A"]);
    const alert = window.locator(".sidebar__section").getByRole("alert");
    await expect(alert).toContainText("forced reorder failure");
    await expect(alert).not.toContainText("Error invoking remote method");
  } finally {
    await harness.close();
  }
});

test("a held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back", async () => {
  const userDataDir = await makeUserDataDir();
  const alphaPath = await makeWorkspace("Alpha");
  const betaPath = await makeWorkspace("Beta");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [alphaPath, betaPath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const alpha = await waitForWorkspaceByPath(window, alphaPath);
    const beta = await waitForWorkspaceByPath(window, betaPath);
    const names = window.locator(
      "[data-testid=workspace-list] > .workspace-group[data-workspace-id] .workspace-row__name",
    );
    const select = (name: string) =>
      window
        .locator("[data-testid=workspace-list] > .workspace-group[data-workspace-id]", {
          has: window.locator(".workspace-row__name", { hasText: new RegExp(`^${name}$`) }),
        })
        .locator(".workspace-row__select");
    const header = window.locator(".sidebar__section .section__head");
    const alert = window.locator(".sidebar__section").getByRole("alert");

    await expect(names).toHaveCount(2);
    const first = (await names.first().innerText()).trim();
    const [top, bottom] = first === "Alpha" ? ["Alpha", "Beta"] : ["Beta", "Alpha"];
    await expect(names).toHaveText([top, bottom]);
    // The second folder moves first; it is dropped onto the first one.
    const movedId = bottom === "Beta" ? beta.id : alpha.id;

    await slowMainIpc(harness, { channels: [desktopIpc.reorderWorkspaces], hold: true });
    await dragFolderOnto(window, select(bottom), select(top));
    await waitForMainIpcCalls(harness, desktopIpc.reorderWorkspaces, 1);
    await expect(names).toHaveText([bottom, top]);
    expect(await readMainIpcReplies(harness, desktopIpc.reorderWorkspaces)).toBe(0);
    await expect(header.getByRole("status", { name: "Saving order..." })).toBeVisible();

    await releaseMainIpc(harness, desktopIpc.reorderWorkspaces);
    await expect(header.getByRole("status", { name: "Saving order..." })).toHaveCount(0);
    await expect.poll(async () => (await getDesktopState(window)).workspaceOrder[0]).toBe(movedId);
    await waitForRendererToApplyReplies(window);
    await expect(names).toHaveText([bottom, top]);

    await slowMainIpc(harness, {
      channels: [desktopIpc.reorderWorkspaces],
      hold: true,
      failWith: "forced project reorder failure",
    });
    await dragFolderOnto(window, select(bottom), select(top));
    await waitForMainIpcCalls(harness, desktopIpc.reorderWorkspaces, 2);
    await releaseMainIpc(harness, desktopIpc.reorderWorkspaces);
    await expect(names).toHaveText([bottom, top]);
    await expect(alert).toContainText("forced project reorder failure");
  } finally {
    await harness.close();
  }
});

async function dragFolderOnto(window: Page, source: Locator, target: Locator): Promise<void> {
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();
  if (!sourceBox || !targetBox) {
    return;
  }
  await window.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
  await window.mouse.down();
  await window.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
    steps: 8,
  });
  await window.mouse.up();
}

async function pinThread(window: Page, title: string): Promise<void> {
  const row = window.locator(".session-row", { hasText: title });
  await row.hover();
  await window.getByRole("button", { name: new RegExp(`Pin ${title}`) }).click();
  // Pinning round-trips through the main process before the row moves into the
  // Pinned section. Wait for that move so the next hover isn't lost to the shift.
  await expect(
    window
      .getByRole("region", { name: "Pinned threads" })
      .getByRole("button", { name: new RegExp(`Unpin ${title}`) }),
  ).toHaveAttribute("aria-pressed", "true");
}

async function dragPinnedThreadAfter(
  window: Page,
  pinnedSection: Locator,
  sourceTitle: string,
  targetTitle: string,
): Promise<void> {
  const sourceBox = await pinnedSection
    .locator(".session-row", { hasText: sourceTitle })
    .boundingBox();
  const targetBox = await pinnedSection
    .locator(".session-row", { hasText: targetTitle })
    .boundingBox();
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();
  if (!sourceBox || !targetBox) {
    return;
  }

  await window.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
  await window.mouse.down();
  await window.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
    steps: 8,
  });
  await window.mouse.up();
}
