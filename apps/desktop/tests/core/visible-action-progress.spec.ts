import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { desktopIpc } from "../../contracts/ipc";
import {
  chooseThreadGrouping,
  createNamedThread,
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  releaseMainIpc,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";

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

function folderRow(window: Page, workspaceId: string): Locator {
  return window.locator(`.workspace-group[data-workspace-id="${workspaceId}"] .workspace-row`);
}

async function hold(harness: DesktopHarness, channel: string) {
  await slowMainIpc(harness, { channels: [channel], hold: true });
}

async function openFolderMenu(window: Page, name: string) {
  await window.getByRole("button", { name: `Workspace actions for ${name}` }).click();
  return window.locator(".workspace-menu").last();
}

async function expectLabelLeftOf(label: Locator, other: Locator) {
  const labelBox = await label.boundingBox();
  const otherBox = await other.boundingBox();
  expect(labelBox).not.toBeNull();
  expect(otherBox).not.toBeNull();
  expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(otherBox!.x);
}

async function setNarrowestSidebar(window: Page) {
  const separator = window.getByRole("separator", { name: "Sidebar width" });
  await separator.focus();
  await separator.press("Home");
  await expect
    .poll(async () => (await window.locator("aside.sidebar").boundingBox())?.width)
    .toBe(200);
}

async function expectPainted(window: Page, target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  const shown = await window.screenshot({ clip: box!, animations: "disabled" });
  await target.evaluate((el) => {
    (el as HTMLElement).style.visibility = "hidden";
  });
  const hidden = await window.screenshot({ clip: box!, animations: "disabled" });
  await target.evaluate((el) => {
    (el as HTMLElement).style.visibility = "";
  });
  expect(shown.equals(hidden)).toBe(false);
}

async function expectReadableText(window: Page, label: Locator) {
  await expect(label).toBeVisible();
  const box = await label.boundingBox();
  expect(box).not.toBeNull();
  const full = await label.evaluate((el) => el.scrollWidth);
  expect(box!.width).toBeGreaterThanOrEqual(Math.min(28, full) - 0.5);
  await expectPainted(window, label);
}

async function expectVisibleLabel(window: Page, status: Locator, text: string) {
  const label = status.locator(".action-indicator__label");
  await expect(label).toBeVisible();
  await expect(label).toHaveText(text);
  await expect(label).toHaveAttribute("aria-hidden", "true");
  await expectReadableText(window, label);
  return label;
}

test("a slowed archive shows its progress text on the thread row", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("visible-archive")]);
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Archive me");
    await hold(harness, desktopIpc.archiveSession);

    const row = threadRow(window, "Archive me");
    await row.hover();
    window.once("dialog", (dialog) => void dialog.accept());
    await row.getByLabel("Archive Archive me").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);
    await window.getByTestId("composer").hover();

    const status = row.getByRole("status", { name: "Archiving..." });
    await expectVisibleLabel(window, status, "Archiving...");
    await captureProof(window, "visible-row.png");

    await row.hover();
    const label = await expectVisibleLabel(window, status, "Archiving...");
    await expectLabelLeftOf(label, row.locator(".session-row__action-cluster"));
    await captureProof(window, "visible-row-hovered.png");

    await releaseMainIpc(harness, desktopIpc.archiveSession);
  } finally {
    await harness.close();
  }
});

test("a slowed project rename shows its progress text on the folder row", async () => {
  test.setTimeout(90_000);
  const project = await makeWorkspace("visible-rename");
  const { harness, window } = await launchWith([project]);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await setNarrowestSidebar(window);
    await chooseThreadGrouping(window, "workspace");
    const row = folderRow(window, workspace.id);
    await hold(harness, desktopIpc.renameWorkspace);

    const menu = await openFolderMenu(window, workspace.name);
    await menu.getByRole("button", { name: "Edit name" }).click();
    const input = window.getByRole("textbox", { name: `Rename ${workspace.name}` });
    await input.fill("Renamed slowly");
    await input.press("Enter");
    await waitForMainIpcCalls(harness, desktopIpc.renameWorkspace, 1);

    await window.getByTestId("topbar").hover();
    const status = row.getByRole("status", { name: "Renaming..." });
    const label = await expectVisibleLabel(window, status, "Renaming...");
    expect((await row.locator(".workspace-row__name").boundingBox())!.width).toBeGreaterThan(0);
    await expect(row.locator(".workspace-row__name")).toBeVisible();
    const runButton = row.getByRole("button", { name: /^Run a script in / });
    const newThread = row.getByRole("button", { name: /^New thread in / });
    await expect(runButton).toBeHidden();
    await expect(newThread).toBeHidden();
    await expectLabelLeftOf(label, row.getByRole("button", { name: /^Workspace actions for / }));
    await captureProof(window, "visible-folder.png");

    await row.hover();
    await expect(newThread).toBeVisible();
    await expect(status.locator(".action-indicator__label")).toBeHidden();
    await expectPainted(window, status.locator(".action-indicator__spinner"));
    await expectLabelLeftOf(status, newThread);

    await window.getByTestId("topbar").hover();
    const select = row.locator(".workspace-row__select");
    await select.focus();
    await select.press("Shift+Tab");
    await window.keyboard.press("Tab");
    await expect(select).toBeFocused();
    await expect(newThread).toBeVisible();
    await expect(status.locator(".action-indicator__label")).toBeHidden();
    await window.keyboard.press("Tab");
    await expect(newThread).toBeFocused();

    await releaseMainIpc(harness, desktopIpc.renameWorkspace);
  } finally {
    await harness.close();
  }
});

test("two pending actions on a thread row at the narrowest sidebar show one progress text inside the row", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("visible-two")]);
  try {
    await createNamedThread(window, "Keep me");
    await createNamedThread(window, "Archive me");
    await setNarrowestSidebar(window);
    await slowMainIpc(harness, {
      channels: [desktopIpc.archiveSession, desktopIpc.setSessionPinned],
      hold: true,
    });

    const row = threadRow(window, "Archive me");
    await row.hover();
    window.once("dialog", (dialog) => void dialog.accept());
    await row.getByLabel("Archive Archive me").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);
    await row.hover();
    await row.getByRole("button", { name: /^Pin Archive me/ }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);
    await row.hover();

    await expect(row.getByRole("status", { name: "Pinning...", exact: true })).toHaveCount(1);
    await expect(row.getByRole("status", { name: "Archiving...", exact: true })).toHaveCount(1);
    await expect(row.locator(".action-indicator__spinner")).toHaveCount(1);
    await expectPainted(window, row.locator(".action-indicator__spinner"));
    const label = row.locator(".action-indicator__label");
    await expect(label).toHaveCount(1);
    await expect(label).toHaveText("Archiving...");
    await expectReadableText(window, label);
    const rowBox = await row.boundingBox();
    const labelBox = await label.boundingBox();
    expect(labelBox!.x).toBeGreaterThanOrEqual(rowBox!.x);
    await expectLabelLeftOf(label, row.locator(".session-row__action-cluster"));
    expect((await row.locator(".session-row__title").boundingBox())!.width).toBeGreaterThan(0);
    await captureProof(window, "visible-row-two-actions.png");

    await releaseMainIpc(harness, desktopIpc.archiveSession);
    await releaseMainIpc(harness, desktopIpc.setSessionPinned);
  } finally {
    await harness.close();
  }
});

test("a slowed header pin shows its progress text next to the thread menu", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("visible-header")]);
  try {
    await createNamedThread(window, "Header thread");
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await hold(harness, desktopIpc.setSessionPinned);

    await window.getByRole("button", { name: "Thread actions" }).click();
    await window.getByRole("button", { name: "Pin thread" }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);

    const headerControl = window.locator(".chat-header__menu-wrap");
    const status = headerControl.getByRole("status", { name: "Pinning..." });
    const label = await expectVisibleLabel(window, status, "Pinning...");
    await expectLabelLeftOf(label, headerControl.getByRole("button", { name: "Thread actions" }));
    await captureProof(window, "visible-header.png");

    await releaseMainIpc(harness, desktopIpc.setSessionPinned);
  } finally {
    await harness.close();
  }
});

test("a slowed grouping change shows only a spinner on the Threads section tools", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("visible-grouping")]);
  try {
    const before = (await getDesktopState(window)).threadGrouping;
    const target = before === "time" ? "workspace" : "time";
    const threadsControls = window.locator(".section__head .section__tools");
    await hold(harness, desktopIpc.setThreadGrouping);
    await window.getByRole("button", { name: "Customize Sidebar" }).click();
    await window.getByRole("menuitem", { name: "Grouping" }).click();
    await window
      .getByRole("menuitemradio", { name: target === "time" ? "Time" : "Workspace", exact: true })
      .click();
    await waitForMainIpcCalls(harness, desktopIpc.setThreadGrouping, 1);

    const status = threadsControls.getByRole("status", { name: "Changing grouping..." });
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute("title", "Changing grouping...");
    await expectPainted(window, status.locator(".action-indicator__spinner"));
    await expect(threadsControls.locator(".action-indicator__label")).toHaveCount(0);

    await releaseMainIpc(harness, desktopIpc.setThreadGrouping);
  } finally {
    await harness.close();
  }
});
