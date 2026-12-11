import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  pasteTinyPngViaClipboard,
  pasteTinyPngViaEditPaste,
  sendTextPasteShortcut,
} from "../helpers/electron-app";

async function launchWithWorkspace(name: string) {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(name);
  return launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
}

test("paste shortcut attaches a clipboard image once in the thread composer", async () => {
  test.setTimeout(30_000);
  const harness = await launchWithWorkspace("clipboard-paste-thread-workspace");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Clipboard paste session");

    const observed = await pasteTinyPngViaClipboard(harness, window);
    expect(observed).toEqual({
      keyHandled: { sends: 1, canceled: true },
      mainImageSends: 1,
      composerAttachmentsInMain: 1,
      chips: 1,
      rendererKeyDowns: 0,
      rendererPastes: 0,
    });
    await expect(window.getByRole("button", { name: "View pasted-image.png" })).toBeVisible();
    await expect(window.getByTestId("composer")).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("paste shortcut attaches a clipboard image once in the new-thread composer", async () => {
  test.setTimeout(30_000);
  const harness = await launchWithWorkspace("clipboard-paste-new-thread-workspace");
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);

    const observed = await pasteTinyPngViaClipboard(harness, window, "new-thread-composer");
    expect(observed).toEqual({
      keyHandled: { sends: 1, canceled: true },
      mainImageSends: 1,
      composerAttachmentsInMain: 0,
      chips: 1,
      rendererKeyDowns: 0,
      rendererPastes: 0,
    });
    await expect(window.getByRole("button", { name: "View pasted-image.png" })).toBeVisible();
    await expect(window.getByTestId("new-thread-composer")).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("edit paste attaches a clipboard image once in the thread composer", async () => {
  test.setTimeout(30_000);
  const harness = await launchWithWorkspace("clipboard-edit-paste-thread-workspace");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Edit paste session");

    await pasteTinyPngViaEditPaste(harness, window);
    await expect(window.locator(".composer-attachment").first()).toBeVisible();
    expect(await window.locator(".composer-attachment").count()).toBe(1);
    await expect(window.getByRole("button", { name: "View image.png" })).toBeVisible();
    await expect(window.getByTestId("composer")).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("edit paste attaches a clipboard image once in the new-thread composer", async () => {
  test.setTimeout(30_000);
  const harness = await launchWithWorkspace("clipboard-edit-paste-new-thread-workspace");
  try {
    const window = await harness.firstWindow();
    await openNewThread(window);

    await pasteTinyPngViaEditPaste(harness, window, "new-thread-composer");
    await expect(window.locator(".composer-attachment").first()).toBeVisible();
    expect(await window.locator(".composer-attachment").count()).toBe(1);
    await expect(window.getByRole("button", { name: "View image.png" })).toBeVisible();
    await expect(window.getByTestId("new-thread-composer")).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("paste shortcut pastes clipboard text in the thread composer", async () => {
  test.setTimeout(30_000);
  const harness = await launchWithWorkspace("clipboard-paste-text-workspace");
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Clipboard text paste session");

    const observed = await sendTextPasteShortcut(harness, window, "pasted clipboard text");
    expect(observed.mainImageSends).toBe(0);
    expect(observed.rendererKeyDowns).toBe(1);
    await expect(window.locator(".composer-attachment")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
