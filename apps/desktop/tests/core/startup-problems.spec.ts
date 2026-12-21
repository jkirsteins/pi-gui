import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openStartupProblems,
} from "../helpers/electron-app";

function missingFolders(count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    join("/tmp", "pi-gui-missing-folders", `missing-project-with-a-long-name-${index}`),
  );
}

test("many startup problems show as one sidebar entry and no box", async () => {
  const userDataDir = await makeUserDataDir();
  await writeFile(join(userDataDir, "scheduled-tasks.json"), "{not json");
  const workspace = await makeWorkspace("startup-problems-many");
  const app = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace, ...missingFolders(40)],
    testMode: "background",
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByTestId("sidebar-startup-problems")).toContainText(
      "41 startup problems",
    );
    await expect(window.getByTestId("startup-diagnostics")).toHaveCount(0);
    await expect(window.locator(".startup-diagnostics")).toHaveCount(0);
    await window.getByTestId("sidebar-scheduled").click();
    await expect(window.getByTestId("sidebar-startup-problems")).toContainText(
      "41 startup problems",
    );
    await expect(window.getByTestId("startup-diagnostics")).toHaveCount(0);
    await expect(window.locator(".startup-diagnostics")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("a problem that stops startup early shows in the sidebar entry", async () => {
  const userDataDir = await makeUserDataDir();
  await writeFile(join(userDataDir, "ui-state.json"), "{not json");
  const app = await launchDesktop(userDataDir, { testMode: "background" });
  try {
    const window = await app.firstWindow();
    await expect(window.getByTestId("sidebar-startup-problems")).toContainText("1 startup problem");
    await expect(window.getByTestId("sidebar-startup-problems")).not.toContainText("problems");
    const list = await openStartupProblems(window);
    await expect(list.getByTestId("startup-problem")).toHaveCount(1);
    await expect(list).toContainText(/Invalid ui-state/);
  } finally {
    await app.close();
  }
});

test("no startup problems means no sidebar entry", async () => {
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("startup-problems-none");
  const app = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByTestId("sidebar-scheduled")).toBeVisible();
    await expect(window.getByTestId("sidebar-startup-problems")).toHaveCount(0);
    await window.getByTestId("sidebar-toggle").click();
    await expect(window.getByTestId("sidebar-scheduled")).toHaveCount(0);
    await expect(window.getByTestId("sidebar-toggle-startup-dot")).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test("a collapsed sidebar marks the toggle while there are startup problems", async () => {
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("startup-problems-dot");
  const app = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace, ...missingFolders(3)],
    testMode: "background",
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByTestId("sidebar-startup-problems")).toContainText(
      "3 startup problems",
    );
    await window.getByTestId("sidebar-toggle").click();
    await expect(window.getByTestId("sidebar-startup-problems")).toHaveCount(0);
    await expect(window.getByTestId("sidebar-toggle-startup-dot")).toBeVisible();
    await window.getByTestId("sidebar-toggle").click();
    await expect(window.getByTestId("sidebar-toggle-startup-dot")).toHaveCount(0);
    await expect(window.getByTestId("sidebar-startup-problems")).toContainText(
      "3 startup problems",
    );
  } finally {
    await app.close();
  }
});

test("the startup problems list groups missing folders and scrolls inside the window", async () => {
  const userDataDir = await makeUserDataDir();
  await writeFile(join(userDataDir, "scheduled-tasks.json"), "{not json");
  const workspace = await makeWorkspace("startup-problems-list");
  const missing = missingFolders(40);
  const app = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspace, ...missing],
    testMode: "background",
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByTestId("sidebar-startup-problems")).toContainText(
      "41 startup problems",
    );
    const list = await openStartupProblems(window);
    await expect(list.getByTestId("startup-problems-folders-heading")).toHaveCount(1);
    await expect(list.getByTestId("startup-problems-folders-heading")).toHaveText(
      "Saved projects not found",
    );
    await expect(list.getByTestId("startup-problem")).toHaveCount(41);
    const texts = await list.getByTestId("startup-problem").allTextContents();
    for (const path of missing) {
      expect(texts.filter((text) => text.trim() === path)).toHaveLength(1);
    }
    expect(
      texts.filter((text) => text.startsWith("Scheduled tasks could not be loaded")),
    ).toHaveLength(1);
    const metrics = await list.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    const dialog = window.getByTestId("startup-problems-dialog");
    const box = await dialog.boundingBox();
    const viewport = await window.evaluate(() => globalThis.innerHeight);
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport);
    await window.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await openStartupProblems(window);
    await window.getByTestId("startup-problems-close").click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await app.close();
  }
});
