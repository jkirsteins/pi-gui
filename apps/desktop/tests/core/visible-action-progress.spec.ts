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

async function expectVisibleLabel(status: Locator, text: string) {
  const label = status.locator(".action-indicator__label");
  await expect(label).toBeVisible();
  await expect(label).toHaveText(text);
  await expect(label).toHaveAttribute("aria-hidden", "true");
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
    await row.getByLabel("Archive Archive me").click();
    await waitForMainIpcCalls(harness, desktopIpc.archiveSession, 1);
    await window.getByTestId("composer").hover();

    const status = row.getByRole("status", { name: "Archiving..." });
    await expectVisibleLabel(status, "Archiving...");
    await captureProof(window, "visible-row.png");

    await row.hover();
    const label = await expectVisibleLabel(status, "Archiving...");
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
    await chooseThreadGrouping(window, "workspace");
    const row = folderRow(window, workspace.id);
    await hold(harness, desktopIpc.renameWorkspace);

    const menu = await openFolderMenu(window, workspace.name);
    await menu.getByRole("button", { name: "Edit name" }).click();
    const input = window.getByRole("textbox", { name: `Rename ${workspace.name}` });
    await input.fill("Renamed slowly");
    await input.press("Enter");
    await waitForMainIpcCalls(harness, desktopIpc.renameWorkspace, 1);

    const status = row.getByRole("status", { name: "Renaming..." });
    const label = await expectVisibleLabel(status, "Renaming...");
    await expect(row.locator(".workspace-row__name")).toBeVisible();
    await expectLabelLeftOf(label, row.getByRole("button", { name: /^New thread in / }));
    await captureProof(window, "visible-folder.png");

    await releaseMainIpc(harness, desktopIpc.renameWorkspace);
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
    const label = await expectVisibleLabel(status, "Pinning...");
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
    await expect(threadsControls.locator(".action-indicator__label")).toHaveCount(0);

    await releaseMainIpc(harness, desktopIpc.setThreadGrouping);
  } finally {
    await harness.close();
  }
});
