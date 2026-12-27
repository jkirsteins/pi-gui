import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  chooseThreadGrouping,
  clickSession,
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  writeProjectExtension,
  readMainIpcCallArgs,
  readMainIpcCalls,
  releaseMainIpc,
  selectSession,
  sessionRowSelect,
  slowMainIpc,
  streamAssistantDeltas,
  waitForMainIpcCalls,
  waitForMainIpcReplies,
  waitForRendererToApplyReplies,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";

const proofDir = process.env.PI_APP_THREAD_SELECTION_PROOF_DIR;

// The harness allows an app up to 120 s to quit on a loaded machine, so a test needs more than that.
const TEST_TIMEOUT_MS = 240_000;

const SELECT_THREAD = desktopIpc.selectSession;
const SELECT_PROJECT = desktopIpc.selectWorkspace;
const VIEW = desktopIpc.setActiveView;

async function launchSingle(name: string): Promise<{
  harness: DesktopHarness;
  window: Page;
  workspacePath: string;
}> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace(name);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, workspacePath);
  return { harness, window, workspacePath };
}

async function launchPair(name: string): Promise<{
  harness: DesktopHarness;
  window: Page;
  alphaPath: string;
  betaPath: string;
  betaId: string;
}> {
  const userDataDir = await makeUserDataDir();
  const alphaPath = await makeWorkspace(`${name}-red`);
  const betaPath = await makeWorkspace(`${name}-blue`);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [alphaPath, betaPath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, alphaPath);
  await waitForWorkspaceByPath(window, betaPath);
  const state = await getDesktopState(window);
  await chooseThreadGrouping(window, "workspace");
  const betaId = state.workspaces.find((workspace) => workspace.path === betaPath)!.id;
  return { harness, window, alphaPath, betaPath, betaId };
}

async function sessionIds(
  window: Page,
  title: string,
): Promise<{
  workspaceId: string;
  sessionId: string;
}> {
  const state = await getDesktopState(window);
  for (const workspace of state.workspaces) {
    const session = workspace.sessions.find((entry) => entry.title === title);
    if (session) {
      return { workspaceId: workspace.id, sessionId: session.id };
    }
  }
  throw new Error(`No thread titled ${title}`);
}

async function expectMainThread(window: Page, title: string): Promise<void> {
  const ids = await sessionIds(window, title);
  await expect
    .poll(async () => {
      const state = await getDesktopState(window);
      return state.selectedSessionId;
    })
    .toBe(ids.sessionId);
}

async function openThread(window: Page, title: string): Promise<void> {
  await selectSession(window, title);
  await expect(window.locator("footer.composer")).not.toHaveAttribute("aria-busy", "true");
}

function activeRows(window: Page) {
  return window.locator(".session-row--active");
}

async function streamReplies(
  harness: DesktopHarness,
  window: Page,
  prefix: string,
  count: number,
): Promise<void> {
  for (let n = 1; n <= count; n += 1) {
    await streamAssistantDeltas(harness, window, [`${prefix} ${n}`], `${prefix}-run-${n}`);
  }
}

/** The row with `text` lies inside the visible area of the transcript pane once its layout is settled. */
async function expectRowInPane(window: Page, text: string): Promise<void> {
  const pane = window.getByTestId("timeline-pane");
  await expect(pane).toHaveAttribute("data-layout", "settled");
  await expect
    .poll(async () => {
      const paneBox = await pane.boundingBox();
      const rowBox = await window.getByTestId("transcript").getByText(text).first().boundingBox();
      if (!paneBox || !rowBox) return false;
      return (
        rowBox.y >= paneBox.y - 1 && rowBox.y + rowBox.height <= paneBox.y + paneBox.height + 1
      );
    })
    .toBe(true);
}

function composerFooter(window: Page) {
  return window.locator("footer.composer");
}

test("rapid thread clicks end on the last one without flipping back", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window } = await launchSingle("rapid-thread");
  try {
    for (const title of ["One", "Two", "Three", "Four"]) {
      await createNamedThread(window, title);
    }
    await openThread(window, "One");
    const ids = {
      two: await sessionIds(window, "Two"),
      three: await sessionIds(window, "Three"),
      four: await sessionIds(window, "Four"),
    };

    await slowMainIpc(harness, { channels: [SELECT_THREAD], hold: true });
    for (const title of ["Two", "Three", "Four", "Four"]) {
      await clickSession(window, title);
      await expect(window.locator(".chat-header__title")).toHaveText(title);
    }

    await window.evaluate(() => {
      const log: Array<[string, string]> = [];
      (window as unknown as { __selectionLog: Array<[string, string]> }).__selectionLog = log;
      new MutationObserver(() => {
        log.push([
          document.querySelector(".chat-header__title")?.textContent ?? "",
          document.querySelector(".session-row--active .session-row__title")?.textContent ?? "",
        ]);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    });
    await releaseMainIpc(harness, SELECT_THREAD);
    await expectMainThread(window, "Four");
    await expect(window.getByTestId("composer")).toBeVisible();
    await window.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );

    const log = await window.evaluate(
      () => (window as unknown as { __selectionLog: Array<[string, string]> }).__selectionLog,
    );
    expect(log.length).toBeGreaterThan(0);
    for (const entry of log) {
      expect(entry).toEqual(["Four", "Four"]);
    }
    await expect(window.locator(".chat-header__title")).toHaveText("Four");
    await expect(activeRows(window)).toContainText("Four");
    expect(await readMainIpcCalls(harness, SELECT_THREAD)).toBe(3);
    expect(await readMainIpcCallArgs(harness, SELECT_THREAD)).toEqual([
      [ids.two],
      [ids.three],
      [ids.four],
    ]);
  } finally {
    await harness.close();
  }
});

test("a slowed click on a viewed thread shows its cached transcript at once", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window } = await launchSingle("instant-viewed");
  try {
    await createNamedThread(window, "Alpha");
    await streamAssistantDeltas(harness, window, ["alpha reply"]);
    await createNamedThread(window, "Bravo");
    await streamReplies(harness, window, "bravo reply", 30);
    await openThread(window, "Alpha");
    await openThread(window, "Bravo");
    await openThread(window, "Alpha");
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("alpha reply");
    const alphaIds = await sessionIds(window, "Alpha");
    const bravoIds = await sessionIds(window, "Bravo");

    await slowMainIpc(harness, { channels: [SELECT_THREAD], hold: true });
    await clickSession(window, "Bravo");

    await expect(window.locator(".chat-header__title")).toHaveText("Bravo");
    await expect(activeRows(window)).toHaveCount(1);
    await expect(activeRows(window)).toContainText("Bravo");
    await expect(transcript).toContainText("bravo reply 30");
    await expect(transcript).not.toContainText("alpha reply");
    await expect(transcript.getByRole("status", { name: "Loading history..." })).toHaveCount(0);
    await expectRowInPane(window, "bravo reply 30");
    expect((await getDesktopState(window)).selectedSessionId).toBe(alphaIds.sessionId);

    await waitForMainIpcCalls(harness, SELECT_THREAD, 1);
    expect(await readMainIpcCalls(harness, SELECT_THREAD)).toBe(1);
    expect(await readMainIpcCallArgs(harness, SELECT_THREAD)).toEqual([[bravoIds]]);

    await releaseMainIpc(harness, SELECT_THREAD);
    await expectMainThread(window, "Bravo");
    await expect(transcript.getByRole("status", { name: "Loading history..." })).toHaveCount(0);
    await expectRowInPane(window, "bravo reply 30");
  } finally {
    await harness.close();
  }
});

test("a slowed click on a thread that is not cached shows loading history and takes typing", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window, workspacePath } = await launchSingle("instant-cold");
  try {
    await createNamedThread(window, "Alpha");
    await streamAssistantDeltas(harness, window, ["alpha reply"]);
    await createNamedThread(window, "Bravo");
    await streamAssistantDeltas(harness, window, ["bravo reply"]);
    const composer = window.getByTestId("composer");
    await composer.fill("saved bravo");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("saved bravo");
    await openThread(window, "Alpha");
    await expectMainThread(window, "Alpha");
    await window.reload();
    await waitForWorkspaceByPath(window, workspacePath);
    await expect(window.locator(".chat-header__title")).toHaveText("Alpha");
    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText("alpha reply");

    await slowMainIpc(harness, { channels: [SELECT_THREAD], hold: true });
    await clickSession(window, "Bravo");
    await window.keyboard.type("typed");

    await expect(window.locator(".chat-header__title")).toHaveText("Bravo");
    await expect(transcript.getByRole("status", { name: "Loading history..." })).toBeVisible();
    await expect(transcript).not.toContainText("alpha reply");
    await expect(composerFooter(window)).not.toHaveAttribute("aria-busy", "true");
    await expect(composer).toHaveValue("typed");
    if (proofDir) {
      await mkdir(proofDir, { recursive: true });
      await window.screenshot({ path: join(proofDir, "loading-history-while-main-held.png") });
    }

    await releaseMainIpc(harness, SELECT_THREAD);
    await expect(transcript).toContainText("bravo reply");
    await expect(transcript.getByRole("status", { name: "Loading history..." })).toHaveCount(0);
    await expect(composer).toHaveValue("saved bravo\ntyped");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("saved bravo\ntyped");
    await expect
      .poll(async () =>
        composer.evaluate((el) => {
          const area = el as HTMLTextAreaElement;
          return [
            document.activeElement === area,
            area.selectionStart === area.value.length,
            area.selectionEnd === area.value.length,
          ];
        }),
      )
      .toEqual([true, true, true]);
  } finally {
    await harness.close();
  }
});

test("drafts show at once and take typing across a slowed switch", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window } = await launchSingle("draft-thread");
  try {
    await createNamedThread(window, "Draft Alpha");
    await createNamedThread(window, "Draft Bravo");
    const composer = window.getByTestId("composer");
    await composer.fill("bravo draft");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("bravo draft");
    await openThread(window, "Draft Alpha");
    await composer.fill("alpha draft");
    const alphaIds = await sessionIds(window, "Draft Alpha");

    await slowMainIpc(harness, { channels: [SELECT_THREAD], hold: true });
    await clickSession(window, "Draft Bravo");

    await expect(window.locator(".chat-header__title")).toHaveText("Draft Bravo");
    await expect(composer).toHaveValue("bravo draft");
    await expect(composerFooter(window)).not.toHaveAttribute("aria-busy", "true");
    await composer.press("End");
    await window.keyboard.type(" more");
    await expect(composer).toHaveValue("bravo draft more");

    await releaseMainIpc(harness, SELECT_THREAD);
    await expectMainThread(window, "Draft Bravo");
    await expect(composer).toHaveValue("bravo draft more");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("bravo draft more");

    await window.evaluate(
      ([draft, target]) => globalThis.window.piApp?.updateComposerDraft(draft, target),
      ["newer alpha draft", alphaIds] as const,
    );
    await slowMainIpc(harness, { channels: [SELECT_THREAD], hold: true });
    await clickSession(window, "Draft Alpha");
    await expect(window.locator(".chat-header__title")).toHaveText("Draft Alpha");
    await expect(composer).toHaveValue("alpha draft");
    await releaseMainIpc(harness, SELECT_THREAD);
    await expect(composer).toHaveValue("newer alpha draft");
  } finally {
    await harness.close();
  }
});

const waitExtensionSource = String.raw`
export default function waitExtension(pi) {
  pi.registerCommand("wait", {
    description: "Wait six seconds",
    handler: async (_args, ctx) => {
      await new Promise((resolve) => setTimeout(resolve, 6000));
      ctx.ui.notify("waited", "info");
    },
  });
}
`;

test("a thread click answers while a slow slash command runs", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("slow-command");
  await writeProjectExtension(workspacePath, "wait.ts", waitExtensionSource);
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Bravo");
    await streamAssistantDeltas(harness, window, ["bravo reply"]);
    await createNamedThread(window, "Alpha");
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const key = `${state.selectedWorkspaceId}:${state.selectedSessionId}`;
        return state.sessionCommandsBySession[key]?.some((command) => command.name === "wait");
      })
      .toBe(true);
    const composer = window.getByTestId("composer");
    await composer.fill("/wait");
    await composer.press("Enter");
    await window.waitForTimeout(300);

    await clickSession(window, "Bravo");
    const clickedAt = Date.now();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId, { timeout: 2000 })
      .toBe((await sessionIds(window, "Bravo")).sessionId);
    await expect(window.getByTestId("transcript")).toContainText("bravo reply");
    expect(Date.now() - clickedAt).toBeLessThan(2500);

    await window.waitForTimeout(Math.max(0, 8000 - (Date.now() - clickedAt)));
    await expectMainThread(window, "Bravo");
    await expect(window.locator(".chat-header__title")).toHaveText("Bravo");
  } finally {
    await harness.close();
  }
});

test("a send while a thread opens waits until main has the thread", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window } = await launchSingle("send-while-opening");
  try {
    await createNamedThread(window, "Alpha");
    await createNamedThread(window, "Bravo");
    await openThread(window, "Alpha");
    const composer = window.getByTestId("composer");
    const transcript = window.getByTestId("transcript");

    await slowMainIpc(harness, { channels: [desktopIpc.submitComposer], delayMs: 0 });
    await slowMainIpc(harness, { channels: [SELECT_THREAD], hold: true });
    await clickSession(window, "Bravo");
    await expect(window.locator(".chat-header__title")).toHaveText("Bravo");
    await window.keyboard.type("for bravo");
    await window.keyboard.press("Enter");
    await expect(composer).toHaveValue("for bravo");
    await window.waitForTimeout(500);
    expect(await readMainIpcCalls(harness, desktopIpc.submitComposer)).toBe(0);
    await window.keyboard.press("Shift+Enter");
    await window.keyboard.type("line 2");
    await expect(composer).toHaveValue("for bravo\nline 2");
    await slowMainIpc(harness, { channels: [desktopIpc.addComposerAttachments], delayMs: 0 });
    await window.evaluate(() => {
      const surface = document.querySelector<HTMLElement>("[data-testid='composer-surface']");
      if (!surface) throw new Error("no composer surface");
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(1024)], "small.png", { type: "image/png" }));
      const event = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { configurable: true, value: transfer });
      surface.dispatchEvent(event);
    });
    await window.waitForTimeout(500);
    expect(await readMainIpcCalls(harness, desktopIpc.addComposerAttachments)).toBe(0);
    await expect(window.locator(".composer-attachment")).toHaveCount(0);

    await releaseMainIpc(harness, SELECT_THREAD);
    await expectMainThread(window, "Bravo");
    await expect(composer).toHaveValue("for bravo\nline 2");
    await composer.press("Enter");
    await expect(transcript).toContainText("for bravo");
    await expect(transcript).toContainText("line 2");
    expect(await readMainIpcCalls(harness, desktopIpc.submitComposer)).toBe(1);
    await openThread(window, "Alpha");
    await expect(transcript).not.toContainText("for bravo");
  } finally {
    await harness.close();
  }
});

test("a failed click back to the open thread restores its draft", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window } = await launchSingle("return-failure");
  try {
    await createNamedThread(window, "Draft Alpha");
    await createNamedThread(window, "Draft Bravo");
    await openThread(window, "Draft Alpha");
    const composer = window.getByTestId("composer");
    await composer.fill("saved alpha draft");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("saved alpha draft");
    const alphaIds = await sessionIds(window, "Draft Alpha");

    await slowMainIpc(harness, {
      channels: [SELECT_THREAD],
      hold: true,
      failWith: "forced thread failure",
    });
    await clickSession(window, "Draft Bravo");
    await expect(window.locator(".chat-header__title")).toHaveText("Draft Bravo");
    await clickSession(window, "Draft Alpha");
    await expect(window.locator(".chat-header__title")).toHaveText("Draft Alpha");
    await expect(composer).toHaveValue("saved alpha draft");
    await expect(composerFooter(window)).not.toHaveAttribute("aria-busy", "true");
    await waitForMainIpcCalls(harness, SELECT_THREAD, 2);
    await releaseMainIpc(harness, SELECT_THREAD);

    await expect(window.getByRole("alert")).toContainText("forced thread failure");
    await expect(window.locator(".chat-header__title")).toHaveText("Draft Alpha");
    expect((await getDesktopState(window)).selectedSessionId).toBe(alphaIds.sessionId);
    await expect(composer).toHaveValue("saved alpha draft");
    await expect(window.locator("footer.composer")).not.toHaveAttribute("aria-busy", "true");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("saved alpha draft");
  } finally {
    await harness.close();
  }
});

test("a slowed project click selects the project at once", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window, alphaPath, betaPath, betaId } = await launchPair("project-click");
  try {
    await createNamedThread(window, "Alpha thread", { workspaceName: basename(alphaPath) });
    const state = await getDesktopState(window);
    const alphaId = state.workspaces.find((workspace) => workspace.path === alphaPath)!.id;
    const row = (id: string) =>
      window.locator(`.workspace-group[data-workspace-id="${id}"] .workspace-row`);

    await slowMainIpc(harness, { channels: [SELECT_PROJECT], hold: true });
    await window
      .locator(`.workspace-group[data-workspace-id="${betaId}"] .workspace-row__select`)
      .click();

    await expect(row(betaId)).toHaveClass(/workspace-row--active/);
    await expect(row(alphaId)).not.toHaveClass(/workspace-row--active/);
    await expect(window.locator(".topbar__workspace")).toHaveText(basename(betaPath));
    expect((await getDesktopState(window)).selectedWorkspaceId).toBe(alphaId);
    await waitForMainIpcCalls(harness, SELECT_PROJECT, 1);
    expect(await readMainIpcCalls(harness, SELECT_PROJECT)).toBe(1);
    expect(await readMainIpcCallArgs(harness, SELECT_PROJECT)).toEqual([[betaId]]);

    await releaseMainIpc(harness, SELECT_PROJECT);
    await expect.poll(async () => (await getDesktopState(window)).selectedWorkspaceId).toBe(betaId);
    await expect(row(betaId)).toHaveClass(/workspace-row--active/);
  } finally {
    await harness.close();
  }
});

test("a draft typed just before a project click stays with its thread", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window, alphaPath, betaId } = await launchPair("project-draft");
  try {
    await createNamedThread(window, "Draft Alpha", { workspaceName: basename(alphaPath) });
    const composer = window.getByTestId("composer");
    await composer.fill("old saved draft");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("old saved draft");

    await slowMainIpc(harness, { channels: [SELECT_PROJECT], hold: true });
    // One task: the edit is still waiting for its 350 ms save when the click switches the thread.
    await window.evaluate((betaId) => {
      const composer = document.querySelector<HTMLTextAreaElement>('[data-testid="composer"]')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        composer,
        "unsaved alpha edit",
      );
      composer.dispatchEvent(new Event("input", { bubbles: true }));
      document
        .querySelector<HTMLButtonElement>(
          '.workspace-group[data-workspace-id="' + betaId + '"] .workspace-row__select',
        )!
        .click();
    }, betaId);
    await expect(
      window.locator(`.workspace-group[data-workspace-id="${betaId}"] .workspace-row`),
    ).toHaveClass(/workspace-row--active/);

    await releaseMainIpc(harness, SELECT_PROJECT);
    await expect.poll(async () => (await getDesktopState(window)).selectedWorkspaceId).toBe(betaId);
    await openThread(window, "Draft Alpha");
    await expect(composer).toHaveValue("unsaved alpha edit");
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("unsaved alpha edit");
  } finally {
    await harness.close();
  }
});

test("a failed thread or project click goes back and shows the error", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window, alphaPath, betaId } = await launchPair("failed-click");
  try {
    await createNamedThread(window, "Alpha", { workspaceName: basename(alphaPath) });
    await createNamedThread(window, "Bravo", { workspaceName: basename(alphaPath) });
    await openThread(window, "Alpha");
    const state = await getDesktopState(window);
    const alphaId = state.workspaces.find((workspace) => workspace.path === alphaPath)!.id;
    const row = (id: string) =>
      window.locator(`.workspace-group[data-workspace-id="${id}"] .workspace-row`);
    const alphaIds = await sessionIds(window, "Alpha");

    await slowMainIpc(harness, {
      channels: [SELECT_THREAD],
      hold: true,
      failWith: "forced thread failure",
    });
    await clickSession(window, "Bravo");
    await expect(window.locator(".chat-header__title")).toHaveText("Bravo");
    await waitForMainIpcCalls(harness, SELECT_THREAD, 1);
    await releaseMainIpc(harness, SELECT_THREAD);

    await expect(window.locator(".chat-header__title")).toHaveText("Alpha");
    await expect(activeRows(window)).toContainText("Alpha");
    expect((await getDesktopState(window)).selectedSessionId).toBe(alphaIds.sessionId);
    const alert = window.getByRole("alert");
    await expect(alert).toContainText("forced thread failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(window.getByRole("alert")).toHaveCount(0);

    await slowMainIpc(harness, {
      channels: [SELECT_PROJECT],
      hold: true,
      failWith: "forced project failure",
    });
    await window
      .locator(`.workspace-group[data-workspace-id="${betaId}"] .workspace-row__select`)
      .click();
    await expect(row(betaId)).toHaveClass(/workspace-row--active/);
    await waitForMainIpcCalls(harness, SELECT_PROJECT, 1);
    await releaseMainIpc(harness, SELECT_PROJECT);

    await expect(row(alphaId)).toHaveClass(/workspace-row--active/);
    await expect(row(betaId)).not.toHaveClass(/workspace-row--active/);
    await expect(window.locator(".chat-header__title")).toHaveText("Alpha");
    expect((await getDesktopState(window)).selectedWorkspaceId).toBe(alphaId);
    await expect(window.getByRole("alert")).toContainText("forced project failure");
  } finally {
    await harness.close();
  }
});

test("a thread click replaces a pending view switch", async () => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const { harness, window } = await launchSingle("replace-view");
  try {
    await createNamedThread(window, "Alpha");
    await createNamedThread(window, "Bravo");
    await openThread(window, "Alpha");
    const alphaIds = await sessionIds(window, "Alpha");
    const bravoIds = await sessionIds(window, "Bravo");

    await slowMainIpc(harness, { channels: [VIEW, SELECT_THREAD], delayMs: 8000 });
    const scheduled = window.getByTestId("scheduled-tasks-view");
    await window.getByTestId("sidebar-scheduled").click();
    await expect(scheduled).toBeVisible();

    await clickSession(window, "Bravo");
    await expect(scheduled).toHaveCount(0);
    await expect(window.locator(".chat-header__title")).toHaveText("Bravo");
    await expect(window.getByTestId("composer")).toBeVisible();
    await expect(activeRows(window)).toContainText("Bravo");

    await window.getByTestId("sidebar-scheduled").click();
    await expect(scheduled).toBeVisible();
    const early = await getDesktopState(window);
    expect(early.activeView).toBe("threads");
    expect(early.selectedSessionId).toBe(alphaIds.sessionId);

    await expect
      .poll(
        async () => {
          const current = await getDesktopState(window);
          return [current.activeView, current.selectedSessionId];
        },
        { timeout: 60_000 },
      )
      .toEqual(["scheduled", bravoIds.sessionId]);
    await waitForMainIpcReplies(harness, VIEW, 2);
    await waitForMainIpcReplies(harness, SELECT_THREAD, 1);
    await waitForRendererToApplyReplies(window);
    expect(await readMainIpcCallArgs(harness, VIEW)).toEqual([["scheduled"], ["scheduled"]]);
    expect(await readMainIpcCallArgs(harness, SELECT_THREAD)).toEqual([[bravoIds]]);
    await expect(scheduled).toBeVisible();
  } finally {
    await harness.close();
  }
});
