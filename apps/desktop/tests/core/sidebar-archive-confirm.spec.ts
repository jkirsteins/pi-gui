import { join } from "node:path";
import { expect, test, type Dialog, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

async function launch(name: string, titles: readonly string[]) {
  const userDataDir = await makeUserDataDir("pi-archive-confirm-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(name);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  for (const title of titles) {
    await seedNamedTextSessionFixture(agentDir, workspacePath, {
      title,
      userText: `Synthetic ${title}`,
      assistantText: `Reply ${title}`,
    });
  }
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  return { harness, window };
}

async function archivedAt(window: Page, title: string): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.title === title)?.archivedAt;
}

function activeRow(window: Page, title: string) {
  return window.locator(".session-list > .session-row", { hasText: title });
}

async function clickArchiveIcon(window: Page, rowTitle: string, label: string) {
  const row = window.locator(".session-list .session-row", { hasText: rowTitle }).first();
  await row.hover();
  await row.getByLabel(`Archive ${label}`).click();
}

test("the archive icon asks before archiving a thread that is not done", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launch("archive-confirm-ask", [
    "Plain chat",
    "[Build] Ship the pill",
  ]);
  try {
    const cases = [
      {
        rowTitle: "Plain chat",
        label: "Plain chat",
        message: 'Archive "Plain chat"? It is not done.',
      },
      {
        rowTitle: "Ship the pill",
        label: "[Build] Ship the pill",
        message: 'Archive "Ship the pill"? It is not done.',
      },
    ];
    for (const { rowTitle, label, message } of cases) {
      const fullTitle = label;
      const cancelled = window.waitForEvent("dialog");
      const cancelClick = clickArchiveIcon(window, rowTitle, label);
      const cancelDialog = await cancelled;
      expect(cancelDialog.message()).toBe(message);
      await cancelDialog.dismiss();
      await cancelClick;
      await expect(activeRow(window, rowTitle)).toHaveCount(1);
      for (let i = 0; i < 5; i += 1) {
        expect(await archivedAt(window, fullTitle)).toBeUndefined();
        await window.waitForTimeout(200);
      }

      const accepted = window.waitForEvent("dialog");
      const okClick = clickArchiveIcon(window, rowTitle, label);
      const okDialog = await accepted;
      expect(okDialog.message()).toBe(message);
      await okDialog.accept();
      await okClick;
      await expect.poll(() => archivedAt(window, fullTitle)).toBeTruthy();
    }
  } finally {
    await harness.close();
  }
});

test("the archive icon archives a done, merged or closed thread with no dialog", async () => {
  test.setTimeout(90_000);
  const titles = ["[Done] Ship it", "[Merged] Land it", "[Closed] Drop it"];
  const { harness, window } = await launch("archive-confirm-finished", titles);
  try {
    const dialogs: Dialog[] = [];
    window.on("dialog", async (dialog) => {
      dialogs.push(dialog);
      await dialog.accept();
    });
    for (const title of titles) {
      const shown = title.replace(/^\[\w+\] /, "");
      await clickArchiveIcon(window, shown, title);
      await expect.poll(() => archivedAt(window, title)).toBeTruthy();
    }
    expect(dialogs).toHaveLength(0);
  } finally {
    await harness.close();
  }
});

test("the thread menu and the shortcut archive a thread that is not done with no dialog", async () => {
  test.setTimeout(90_000);
  const titles = ["Menu thread", "Shortcut thread"];
  const { harness, window } = await launch("archive-confirm-other", titles);
  try {
    const dialogs: Dialog[] = [];
    window.on("dialog", async (dialog) => {
      dialogs.push(dialog);
      await dialog.accept();
    });
    const row = activeRow(window, "Menu thread");
    await row.click({ button: "right" });
    await row.getByRole("menu").getByRole("button", { name: "Archive thread" }).click();
    await expect.poll(() => archivedAt(window, "Menu thread")).toBeTruthy();

    await activeRow(window, "Shortcut thread").click();
    await expect(window.locator(".chat-header__title")).toHaveText("Shortcut thread");
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await window.keyboard.press(`${modifier}+Shift+A`);
    await expect.poll(() => archivedAt(window, "Shortcut thread")).toBeTruthy();
    expect(dialogs).toHaveLength(0);
  } finally {
    await harness.close();
  }
});
