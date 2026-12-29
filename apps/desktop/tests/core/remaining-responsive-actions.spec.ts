import { basename, join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { desktopIpc } from "../../contracts/ipc";
import {
  clearSlowMainIpc,
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  readMainIpcCalls,
  readMainIpcReplies,
  releaseMainIpc,
  seedAgentDir,
  seedGpt5Model,
  slowMainIpc,
  stubNextOpenDialog,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { recordShown, timeToShow, timeUntil } from "../helpers/shown-timing";

async function launchSeeded(name: string) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await seedGpt5Model(agentDir);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace(name)],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  return { harness, window };
}

async function hold(harness: DesktopHarness, channel: string, failWith?: string) {
  await slowMainIpc(harness, { channels: [channel], hold: true, failWith });
}

async function release(harness: DesktopHarness, channel: string) {
  await releaseMainIpc(harness, channel);
}

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function askHost(
  harness: DesktopHarness,
  sessionRef: SessionRef,
  request: Record<string, unknown>,
) {
  await emitTestSessionEvent(harness, {
    type: "hostUiRequest",
    sessionRef,
    timestamp: new Date().toISOString(),
    request,
  } as never);
}

const alertAfter = (locator: Locator): Locator =>
  locator.locator("xpath=following-sibling::*[1][@role='alert']");

test("a held start shows its progress and a second submit calls main once", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("remaining-start");
  try {
    const sessionCount = async () =>
      (await getDesktopState(window)).workspaces.reduce(
        (count, workspace) => count + workspace.sessions.length,
        0,
      );
    const before = await sessionCount();
    await openNewThread(window);
    const composer = window.getByTestId("new-thread-composer");
    await composer.fill("start exactly one thread");
    await expect(window.getByRole("button", { name: "Start thread" })).toBeEnabled();
    await hold(harness, desktopIpc.startThread);

    await window.getByRole("button", { name: "Start thread" }).click();
    await waitForMainIpcCalls(harness, desktopIpc.startThread, 1);
    await composer.press("Enter");
    const starting = window.getByRole("button", { name: "Starting thread...", exact: true });
    await expect(starting).toBeDisabled();
    await expect(starting).toHaveAttribute("aria-busy", "true");
    expect(await readMainIpcCalls(harness, desktopIpc.startThread)).toBe(1);

    await release(harness, desktopIpc.startThread);
    await expect(window.getByTestId("composer")).toBeVisible({ timeout: 15_000 });
    await expect.poll(sessionCount).toBe(before + 1);
    expect(await readMainIpcCalls(harness, desktopIpc.startThread)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("a held model change shows at once and can be replaced, and a failed thinking change goes back", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("remaining-model");
  try {
    await createNamedThread(window, "Model thread");
    const composer = window.getByTestId("composer");
    const footer = window.locator(".composer__bar");
    const chip = footer.locator(".model-selector__badge").first();
    await expect(chip).toHaveText("OpenAI - GPT-5 - API key");
    await hold(harness, desktopIpc.setSessionModel);

    await chip.click();
    const modelShown = await timeToShow(chip, "OpenAI - GPT-4o - API key");
    await footer.getByRole("button", { name: "GPT-4o" }).click();
    expect(await modelShown()).toBeLessThan(150);
    await expect(chip).toBeEnabled();
    await expect(chip).toHaveAttribute("aria-busy", "true");
    await expect(
      window.locator("footer.composer").getByRole("status", { name: /^Changing model/ }),
    ).toBeVisible();
    await composer.fill("still typing");
    await expect(window.getByTestId("send")).toBeEnabled();

    await composer.fill("/model");
    const stopRecording = await recordShown(chip);
    const second = await timeToShow(chip, "OpenAI - GPT-5 - API key");
    await window
      .getByTestId("slash-options-menu")
      .getByRole("button", { name: /GPT-5(?![-.\w])/ })
      .first()
      .click();
    expect(await second()).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.setSessionModel, 2);
    await release(harness, desktopIpc.setSessionModel);
    await expect(chip).not.toHaveAttribute("aria-busy", "true");
    const shown = await stopRecording();
    expect(
      shown
        .slice(shown.indexOf("OpenAI - GPT-5 - API key"))
        .filter((v) => v !== "OpenAI - GPT-5 - API key"),
    ).toEqual([]);
    expect(shown).toContain("OpenAI - GPT-5 - API key");
    expect(await readMainIpcCalls(harness, desktopIpc.setSessionModel)).toBe(2);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === state.selectedSessionId)?.config?.modelId;
      })
      .toBe("gpt-5");

    const thinkingChip = footer.locator(".model-selector__badge").nth(1);
    const initialThinking = ((await thinkingChip.textContent()) ?? "").trim();
    const next = initialThinking === "high" ? "low" : "high";
    await hold(harness, desktopIpc.setSessionThinkingLevel, "forced thinking failure");
    await composer.fill("/thinking");
    const thinkingShown = await timeToShow(thinkingChip, next);
    await window
      .getByTestId("slash-options-menu")
      .getByRole("button", { name: new RegExp(`^${next}`, "i") })
      .first()
      .click();
    expect(await thinkingShown()).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.setSessionThinkingLevel, 1);
    await release(harness, desktopIpc.setSessionThinkingLevel);
    await expect(
      window
        .getByTestId("composer-action-errors")
        .getByRole("alert")
        .filter({ hasText: "forced thinking failure" }),
    ).toBeVisible();
    await expect(thinkingChip).toHaveText(initialThinking);
  } finally {
    await harness.close();
  }
});

test("held sign-in and sign-out show progress next to the model picker, run once, and show their errors under their composer", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("remaining-auth");
  try {
    await createNamedThread(window, "Auth thread");
    const composer = window.getByTestId("composer");
    const menu = window.getByTestId("slash-options-menu");
    await hold(harness, desktopIpc.loginProvider, "forced login failure");

    await composer.fill("/login");
    await menu.getByRole("button", { name: /^Anthropic/ }).click();
    await waitForMainIpcCalls(harness, desktopIpc.loginProvider, 1);
    await expect(
      window
        .locator("footer.composer .composer__config")
        .getByRole("status", { name: /^Signing in/ }),
    ).toBeVisible();
    await composer.fill("/login");
    await expect(menu.getByRole("button", { name: /^OpenAI Codex/ })).toBeDisabled();
    await composer.press("Enter");
    await window.waitForTimeout(300);
    await expect(composer).toHaveValue("/login");
    expect(await readMainIpcCalls(harness, desktopIpc.loginProvider)).toBe(1);
    await composer.fill("");
    await release(harness, desktopIpc.loginProvider);
    await expect(
      window
        .getByTestId("composer-action-errors")
        .getByRole("alert")
        .filter({ hasText: "forced login failure" }),
    ).toBeVisible();

    await openNewThread(window);
    await hold(harness, desktopIpc.logoutProvider, "forced logout failure");
    const newComposer = window.getByTestId("new-thread-composer");
    await newComposer.fill("/logout");
    await menu
      .getByRole("button", { name: /^OpenAI/ })
      .first()
      .click();
    await waitForMainIpcCalls(harness, desktopIpc.logoutProvider, 1);
    await expect(
      window.locator(".new-thread__hint").getByRole("status", { name: /^Signing out/ }),
    ).toBeVisible();
    await release(harness, desktopIpc.logoutProvider);
    await expect(
      window
        .getByTestId("new-thread-action-errors")
        .getByRole("alert")
        .filter({ hasText: "forced logout failure" }),
    ).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("a held pause, resume and delete show their result at once, and their failures and a failed Create with pi show where they started", async () => {
  test.setTimeout(150_000);
  const { harness, window } = await launchSeeded("remaining-scheduled");
  try {
    await createNamedThread(window, "Scheduled target");
    const target = await selectedSessionRef(window);
    await window.evaluate(async (ref) => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      await app.createScheduledTask({
        title: "Row task",
        instruction: "Say hi",
        schedule: { kind: "daily", hour: 9, minute: 0, timeZone: "UTC" },
        target: { kind: "existing-thread", ...ref },
      });
    }, target);
    await window.getByTestId("sidebar-scheduled").click();
    const row = window.getByTestId("scheduled-task-row");
    await expect(row).toContainText("Row task");
    const actions = window.getByRole("button", { name: "Actions for Row task" });
    const nextRun = /Next run/;
    await expect(row).toContainText(nextRun);
    const choose = async (name: "Pause" | "Resume" | "Delete") => {
      await actions.click();
      await window.getByRole("button", { name, exact: true }).click();
    };
    const ROW = '[data-testid="scheduled-task-row"]';
    const busy = () => row.getByRole("status", { name: /^(Pausing|Resuming|Deleting)/ });

    await hold(harness, desktopIpc.updateScheduledTask);
    await actions.click();
    const paused = await timeUntil(window, [{ selector: ROW, text: "Paused", count: 1 }]);
    await window.getByRole("button", { name: "Pause", exact: true }).click();
    expect(await paused()).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.updateScheduledTask, 1);
    await expect(row).not.toContainText(nextRun);
    await window.waitForTimeout(400);
    await expect(busy()).toHaveCount(0);
    await actions.click();
    await expect(window.getByRole("button", { name: "Resume", exact: true })).toBeDisabled();
    await actions.click();
    expect(await readMainIpcCalls(harness, desktopIpc.updateScheduledTask)).toBe(1);
    await release(harness, desktopIpc.updateScheduledTask);
    await expect.poll(() => readMainIpcReplies(harness, desktopIpc.updateScheduledTask)).toBe(1);
    await expect(row).toContainText("Paused");

    await hold(harness, desktopIpc.updateScheduledTask);
    await actions.click();
    const resumed = await timeUntil(window, [{ selector: ROW, text: "Paused", count: 0 }]);
    await window.getByRole("button", { name: "Resume", exact: true }).click();
    expect(await resumed()).toBeLessThan(150);
    await window.waitForTimeout(400);
    await expect(busy()).toHaveCount(0);
    await release(harness, desktopIpc.updateScheduledTask);
    await expect(row).toContainText(nextRun);

    await choose("Pause");
    await expect(row).toContainText("Paused");
    await hold(harness, desktopIpc.updateScheduledTask, "forced resume failure");
    await choose("Resume");
    await expect(row).not.toContainText("Paused");
    await release(harness, desktopIpc.updateScheduledTask);
    await expect(row).toContainText("Paused");
    await expect(alertAfter(row)).toContainText("forced resume failure");

    await clearSlowMainIpc(harness);
    await choose("Resume");
    await expect(row).toContainText(nextRun);
    await expect(alertAfter(row)).toHaveCount(0);

    await hold(harness, desktopIpc.updateScheduledTask, "forced pause failure");
    await choose("Pause");
    await expect(row).toContainText("Paused");
    await release(harness, desktopIpc.updateScheduledTask);
    await expect(row).toContainText(nextRun);
    await expect(alertAfter(row)).toContainText("forced pause failure");

    await hold(harness, desktopIpc.deleteScheduledTask, "forced delete failure");
    await actions.click();
    const deleted = await timeUntil(window, [{ selector: ROW, count: 0 }]);
    await window.getByRole("button", { name: "Delete", exact: true }).click();
    expect(await deleted()).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.deleteScheduledTask, 1);
    await release(harness, desktopIpc.deleteScheduledTask);
    // The pause error is still there until dismissed, so both sit under the row.
    await expect(
      row
        .locator("xpath=following-sibling::*[@role='alert']")
        .filter({ hasText: "forced delete failure" }),
    ).toBeVisible();
    await expect(row).toBeVisible();

    await hold(harness, desktopIpc.beginScheduledTaskInterview, "forced interview failure");
    const create = window.getByTestId("scheduled-task-create");
    await create.click();
    await window.getByTestId("scheduled-task-create-with-pi").click();
    await waitForMainIpcCalls(harness, desktopIpc.beginScheduledTaskInterview, 1);
    await create.click();
    await expect(create).toHaveAttribute("aria-busy", "true");
    const interviewStatus = create.locator("xpath=following-sibling::*[1][@role='status']");
    await expect(interviewStatus).toBeVisible();
    await expect(interviewStatus).toHaveAttribute("aria-label", /^Starting interview/);
    await expect(window.getByTestId("scheduled-task-create-with-pi")).toBeDisabled();
    expect(await readMainIpcCalls(harness, desktopIpc.beginScheduledTaskInterview)).toBe(1);
    await release(harness, desktopIpc.beginScheduledTaskInterview);
    const headerAlert = window.locator(
      ".scheduled-tasks-view > header.view-header + [role='alert']",
    );
    await expect(headerAlert).toBeVisible();
    await expect(headerAlert).toContainText("forced interview failure");
  } finally {
    await harness.close();
  }
});

test("a failed save keeps the editor open with its error, and a later save closes it", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("remaining-save");
  try {
    await window.getByTestId("sidebar-scheduled").click();
    await window.getByTestId("scheduled-task-create").click();
    await window.getByTestId("scheduled-task-setup-manually").click();
    const editor = window.getByTestId("scheduled-task-editor");
    await expect(editor).toBeVisible();
    await window.getByTestId("scheduled-task-title").fill("Save me");
    await window.getByTestId("scheduled-task-instruction").fill("Do it");
    await window.getByTestId("scheduled-task-frequency").selectOption("interval");
    await window.getByTestId("scheduled-task-interval").fill("10");
    const save = window.getByTestId("scheduled-task-save");
    await hold(harness, desktopIpc.createScheduledTask, "forced save failure");

    await save.click();
    await waitForMainIpcCalls(harness, desktopIpc.createScheduledTask, 1);
    await expect(save).toBeDisabled();
    await expect(save).toHaveAttribute("aria-busy", "true");
    await expect(editor.getByRole("status", { name: /^Creating scheduled task/ })).toBeVisible();
    await expect(editor.getByRole("button", { name: "Cancel", exact: true })).toBeDisabled();
    await expect(editor.getByRole("button", { name: "Close" })).toBeDisabled();
    await window.getByTestId("scheduled-task-title").press("Escape");
    await expect(editor).toBeVisible();
    await expect(window.getByTestId("scheduled-task-title")).toHaveValue("Save me");
    await window.locator(".scheduled-editor-backdrop").click({ position: { x: 5, y: 5 } });
    await expect(editor).toBeVisible();
    await expect(window.getByTestId("scheduled-task-title")).toHaveValue("Save me");
    await release(harness, desktopIpc.createScheduledTask);
    await expect(editor.getByRole("alert")).toContainText("forced save failure");
    await expect(editor).toBeVisible();

    await clearSlowMainIpc(harness);
    await save.click();
    await expect(editor).toHaveCount(0);
    await expect(window.getByTestId("scheduled-task-row")).toContainText("Save me");
  } finally {
    await harness.close();
  }
});

test("held answers to a question card and a text prompt run once and failures show inside them", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("remaining-question");
  try {
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    await askHost(harness, sessionRef, {
      kind: "select",
      requestId: "remaining-question",
      title: "Pick one",
      options: ["Alpha", "Beta"],
    });
    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Pick one");
    await hold(harness, desktopIpc.answerQuestionCard, "forced answer failure");
    await card.getByRole("checkbox", { name: "Alpha" }).click();
    await window.getByTestId("send").dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.answerQuestionCard, 1);
    await window.waitForTimeout(300);
    expect(await readMainIpcCalls(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await expect(card).toHaveAttribute("aria-busy", "true");
    await expect(card.getByRole("checkbox", { name: "Alpha" })).toBeDisabled();
    await expect(card.getByRole("checkbox", { name: "Beta" })).toBeDisabled();
    await expect(window.getByTestId("send")).toBeDisabled();
    await expect(card.getByRole("status", { name: /^Answering/ })).toBeVisible();
    await release(harness, desktopIpc.answerQuestionCard);
    await expect(card).toBeVisible();
    await expect(card.getByRole("alert")).toContainText("forced answer failure");

    await clearSlowMainIpc(harness);
    await answerCard(window, "Beta", undefined, card);
    await expect(card).toHaveCount(0);

    await askHost(harness, sessionRef, {
      kind: "input",
      requestId: "remaining-prompt",
      title: "Name it",
    });
    const prompt = window.getByRole("dialog");
    await expect(prompt).toBeVisible();
    await hold(harness, desktopIpc.respondToHostUiRequest, "forced prompt failure");
    await prompt.getByTestId("extension-dialog-submit").dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.respondToHostUiRequest, 1);
    await window.waitForTimeout(300);
    expect(await readMainIpcCalls(harness, desktopIpc.respondToHostUiRequest)).toBe(1);
    await expect(prompt).toHaveAttribute("aria-busy", "true");
    await expect(prompt.getByTestId("extension-dialog-submit")).toBeDisabled();
    await expect(prompt.getByTestId("extension-dialog-cancel")).toBeDisabled();
    await expect(prompt.getByRole("status", { name: /^Answering/ })).toBeVisible();
    await release(harness, desktopIpc.respondToHostUiRequest);
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole("alert")).toContainText("forced prompt failure");
  } finally {
    await harness.close();
  }
});

test("a held quick answer runs once and a failure shows under its group", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSeeded("remaining-quick");
  try {
    await createNamedThread(window, "Quick thread");
    const sessionRef = await selectedSessionRef(window);
    await askHost(harness, sessionRef, {
      kind: "select",
      requestId: "remaining-quick",
      title: "Ship it?",
      options: ["Yes", "No"],
      quickAnswer: true,
    });
    await window.evaluate(async () => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      await app.setQuickAnswers(true);
    });
    await openNewThread(window);
    const group = window.locator(".sidebar").getByRole("group", { name: "Ship it?" });
    await expect(group).toBeVisible();
    await hold(harness, desktopIpc.answerQuestionCard, "forced quick answer failure");
    await group.getByRole("button", { name: "Yes" }).dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.answerQuestionCard, 1);
    await window.waitForTimeout(300);
    expect(await readMainIpcCalls(harness, desktopIpc.answerQuestionCard)).toBe(1);
    await expect(group).toHaveAttribute("aria-busy", "true");
    await expect(group.getByRole("button", { name: "Yes" })).toBeDisabled();
    await expect(group.getByRole("button", { name: "No" })).toBeDisabled();
    await expect(group.getByRole("status", { name: /^Answering/ })).toBeVisible();
    await release(harness, desktopIpc.answerQuestionCard);
    await expect(group).toBeVisible();
    await expect(alertAfter(group)).toBeVisible();
    await expect(alertAfter(group)).toContainText("forced quick answer failure");
  } finally {
    await harness.close();
  }
});

test("add folder on the no-projects screen, the project picker and the sidebar share one open-folder action", async () => {
  test.setTimeout(120_000);
  const first = await makeWorkspace("remaining-folder-first");
  const second = await makeWorkspace("remaining-folder-second");
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    await expect(window.getByTestId("empty-state")).toBeVisible();
    await window.evaluate(async () => {
      const app = globalThis.window.piApp;
      if (!app) throw new Error("piApp IPC bridge is unavailable");
      await app.setActiveView("new-thread");
    });
    const button = window.getByRole("button", { name: "Add folder..." });
    await hold(harness, desktopIpc.pickWorkspace, "forced pick failure");
    await button.dblclick();
    await waitForMainIpcCalls(harness, desktopIpc.pickWorkspace, 1);
    await window.waitForTimeout(300);
    expect(await readMainIpcCalls(harness, desktopIpc.pickWorkspace)).toBe(1);
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-busy", "true");
    const pickStatus = button.locator("xpath=following-sibling::*[1][@role='status']");
    await expect(pickStatus).toBeVisible();
    await expect(pickStatus).toHaveAttribute("aria-label", /^Opening folder/);
    await release(harness, desktopIpc.pickWorkspace);
    const pickAlert = button.locator("xpath=following-sibling::*[1][@role='alert']");
    await expect(pickAlert).toBeVisible();
    await expect(pickAlert).toContainText("forced pick failure");

    await clearSlowMainIpc(harness);
    await stubNextOpenDialog(harness, [first]);
    await button.click();
    await waitForWorkspaceByPath(window, first);
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();

    await hold(harness, desktopIpc.pickWorkspace);
    await stubNextOpenDialog(harness, [second]);
    await window.getByTestId("new-thread-project-picker").click();
    await window
      .getByRole("menu", { name: "Project" })
      .getByRole("menuitem", { name: "Add folder..." })
      .click();
    await waitForMainIpcCalls(harness, desktopIpc.pickWorkspace, 1);
    const tools = window.locator(".section__head .section__tools");
    const sidebarButton = tools.getByRole("button", { name: "Open folder", exact: true });
    await expect(sidebarButton).toBeDisabled();
    await sidebarButton.click({ force: true });
    await expect(tools.getByRole("status", { name: /^Opening folder/ })).toBeVisible();
    expect(await readMainIpcCalls(harness, desktopIpc.pickWorkspace)).toBe(1);
    await release(harness, desktopIpc.pickWorkspace);
    await waitForWorkspaceByPath(window, second);
    await expect(window.getByTestId("workspace-list")).toContainText(basename(second));
    expect(await readMainIpcCalls(harness, desktopIpc.pickWorkspace)).toBe(1);
  } finally {
    await harness.close();
  }
});
