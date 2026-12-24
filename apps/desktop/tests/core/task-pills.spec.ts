import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { desktopIpc } from "../../contracts/ipc";
import {
  getDesktopState,
  installIpcInvokeControl,
  readMainIpcCallArgs,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { OPENAI_LOGO_PATH } from "../../src/features/threads/model-mark-logos";
import { askWithRecord } from "../helpers/question-cards";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  blockingCommand,
  createChild,
  selectedRef,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const READ_ONLY_NOTICE =
  "Subagents are read-only. The Lead Agent coordinates with them as necessary.";

async function makeProject(name: string, openspec: boolean): Promise<string> {
  const repo = await makeGitWorkspace(name);
  if (openspec) {
    await mkdir(join(repo, "openspec"), { recursive: true });
    await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
    await run("git", ["add", "."], { cwd: repo });
    await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  }
  return repo;
}

/** Each thread answers by its first user message, so a thread's reply text is known. */
function replyByFirstMessage(extra?: (first: string, request: ScriptedChatRequest) => unknown) {
  return (request: ScriptedChatRequest) => {
    const first = userMessages(request)[0] ?? "";
    const custom = extra?.(first, request);
    if (custom) return custom as never;
    if (first.startsWith("Role: implementer")) return { text: "Implementer reply." };
    if (first.startsWith("Role: designer")) return { text: "Designer reply." };
    if (first.startsWith("Role: reviewer")) return { text: "Reviewer reply." };
    if (first.startsWith("Role: babysitter")) return { text: "Babysitter reply." };
    if (first.includes("Read the parser docs")) return { text: "Helper reply." };
    if (first.includes("Check the spec wording")) return { text: "Designer helper reply." };
    if (first.includes("Say hello")) return { text: "Child hello reply." };
    return { text: "Lead reply." };
  };
}

/** Adds provider `openai` with model `gpt-5` at the scripted server, next to `scripted-test`. */
async function addOpenAiModel(agentDir: string): Promise<void> {
  const modelsPath = join(agentDir, "models.json");
  const models = JSON.parse(await readFile(modelsPath, "utf8")) as {
    providers: Record<string, { baseUrl: string; api: string; apiKey: string; models: unknown[] }>;
  };
  models.providers.openai = { ...models.providers["scripted-test"]!, models: [{ id: "gpt-5" }] };
  await writeFile(modelsPath, JSON.stringify(models));
  const settingsPath = join(agentDir, "settings.json");
  const settings = JSON.parse(await readFile(settingsPath, "utf8")) as { enabledModels: string[] };
  settings.enabledModels = [...settings.enabledModels, "openai/gpt-5"];
  await writeFile(settingsPath, JSON.stringify(settings));
}

async function startRig(
  project: string,
  reply = replyByFirstMessage(),
  extraWorkspaces?: readonly string[],
  withOpenAi = false,
): Promise<StopWorkRig> {
  const rig = await startStopWorkRig({
    workspacePath: project,
    reply,
    ...(withOpenAi ? { seed: addOpenAiModel } : {}),
    ...(extraWorkspaces ? { extraWorkspaces } : {}),
  });
  await waitForWorkspaceByPath(rig.window, project);
  return rig;
}

async function waitForReplies(window: Page, count: number): Promise<void> {
  await expect(window.locator(".timeline-item--assistant")).toHaveCount(count, { timeout: 60_000 });
}

async function startTaskThread(window: Page): Promise<SessionRef> {
  await startThreadFromSurface(window, { environment: "worktree", prompt: "Ship it" });
  await waitForReplies(window, 1);
  return selectedRef(window);
}

const tablist = (window: Page) => window.getByRole("tablist", { name: "Task threads" });
const tab = (window: Page, name: string) => tablist(window).getByRole("tab", { name, exact: true });
const readOnly = (window: Page) => window.getByTestId("composer-read-only");

async function child(rig: StopWorkRig, parent: SessionRef, prompt: string): Promise<SessionRef> {
  const created = await createChild(rig.harness, parent, prompt);
  const childSessionId = String(created.details?.childSessionId);
  let found: SessionRef | undefined;
  await expect
    .poll(async () => {
      const link = (await getDesktopState(rig.window)).childThreadLinks.find(
        (entry) =>
          entry.parentSessionId === parent.sessionId && entry.childSessionId === childSessionId,
      );
      found = link && { workspaceId: link.childWorkspaceId, sessionId: link.childSessionId };
      return Boolean(found);
    })
    .toBe(true);
  return found!;
}

async function sessionTitle(window: Page, ref: SessionRef): Promise<string> {
  const state = await getDesktopState(window);
  return state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)!
    .sessions.find((session) => session.id === ref.sessionId)!.title;
}

async function tabTexts(window: Page): Promise<string[]> {
  return (await tablist(window).getByRole("tab").allTextContents()).map((text) => text.trim());
}

async function expectTabs(window: Page, expected: readonly string[]): Promise<void> {
  await expect.poll(() => tabTexts(window), { timeout: 30_000 }).toEqual(expected);
  expect((await tablist(window).textContent())?.trim()).toBe(expected.join(""));
}

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error("element has no box");
  return result;
}

async function expectPlainComposer(window: Page): Promise<void> {
  await expect(tablist(window)).toHaveCount(0);
  await expect(readOnly(window)).toHaveCount(0);
  await expect(window.getByTestId("composer")).toBeVisible();
  await expect(window.getByTestId("composer")).toBeEditable();
}

test("the pills follow the task's live threads", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-live", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    await expectTabs(window, ["Lead"]);
    await expect(tab(window, "Lead")).toHaveAttribute("aria-selected", "true");
    const pills = await box(tablist(window));
    const surface = await box(window.locator(".composer__surface"));
    expect(pills.y + pills.height).toBeLessThanOrEqual(surface.y);
    expect(surface.y - (pills.y + pills.height)).toBeLessThanOrEqual(16);
    expect(Math.abs(pills.x - surface.x)).toBeLessThanOrEqual(1);

    const babysitter = await child(rig, lead, "Role: babysitter | Effort: low | Task: Ship it");
    const reviewer = await child(rig, lead, "Role: reviewer | Effort: low | Task: Ship it");
    const leadHelper = await child(rig, lead, "Read the parser docs and report back.");
    const implementer = await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    const designer = await child(rig, lead, "Role: designer | Effort: low | Task: Ship it");
    const designerHelper = await child(rig, designer, "Check the spec wording and report back.");

    const leadHelperTitle = await sessionTitle(window, leadHelper);
    const designerHelperTitle = await sessionTitle(window, designerHelper);
    await expectTabs(window, [
      "Lead",
      "Designer",
      "Implementer",
      "Reviewer",
      "PR Babysitter",
      leadHelperTitle,
      designerHelperTitle,
    ]);
    const ids = await tablist(window)
      .getByRole("tab")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-session-id")));
    expect(ids).toEqual([
      lead.sessionId,
      designer.sessionId,
      implementer.sessionId,
      reviewer.sessionId,
      babysitter.sessionId,
      leadHelper.sessionId,
      designerHelper.sessionId,
    ]);
    await expect(tablist(window).locator('[aria-selected="true"]')).toHaveCount(1);
    await expect(tab(window, "Lead")).toHaveAttribute("aria-selected", "true");

    await window.evaluate((target) => globalThis.window.piApp!.archiveSession(target), leadHelper);
    await expectTabs(window, [
      "Lead",
      "Designer",
      "Implementer",
      "Reviewer",
      "PR Babysitter",
      designerHelperTitle,
    ]);
  } finally {
    await rig.close();
  }
});

test("a running worker's pill shows the spinner", async () => {
  test.setTimeout(240_000);
  const gate = await mkdtemp(join(tmpdir(), "task-pills-gate-"));
  const rig = await startRig(
    await makeProject("task-pills-running", true),
    replyByFirstMessage((first, request) => {
      if (!first.startsWith("Role: implementer")) return undefined;
      const tools = request.messages.filter((message) => message.role === "tool").length;
      return tools === 0
        ? { tool: "bash", args: { command: blockingCommand(gate) } }
        : { text: "Implementer reply." };
    }),
  );
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    await expect
      .poll(() =>
        stat(join(gate, "started")).then(
          () => true,
          () => false,
        ),
      )
      .toBe(true);
    await expect(tab(window, "Implementer")).toHaveAttribute("data-indicator", "running");
    await expect(tab(window, "Implementer").locator(".task-pill__status--running")).toHaveCount(1);
    await expect(tab(window, "Lead")).toHaveAttribute("data-indicator", "none");
    const spinner = tab(window, "Implementer").locator(".task-pill__status--running");
    const running = await window.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--status-running)";
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    expect(await spinner.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(running);

    await writeFile(join(gate, "release"), "");
    await expect(tab(window, "Implementer")).toHaveAttribute("data-indicator", "none", {
      timeout: 60_000,
    });
    await expect(tab(window, "Implementer").locator(".task-pill__status--running")).toHaveCount(0);
  } finally {
    await rig.close();
  }
});

test("clicking the implementer pill shows the implementer", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-click", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    const implementer = await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    await expect(tab(window, "Implementer")).toBeVisible();
    await tab(window, "Implementer").click();

    await expect
      .poll(async () => (await selectedRef(window)).sessionId)
      .toBe(implementer.sessionId);
    await expect(window.locator(".timeline-item--assistant").last()).toContainText(
      "Implementer reply.",
      { timeout: 60_000 },
    );
    await expect(window.getByText("Lead reply.")).toHaveCount(0);
    const state = await getDesktopState(window);
    const record = state.workspaces
      .find((workspace) => workspace.id === implementer.workspaceId)!
      .sessions.find((session) => session.id === implementer.sessionId)!;
    const title =
      state.sessionExtensionUiBySession[`${implementer.workspaceId}:${implementer.sessionId}`]
        ?.title || record.title;
    await expect(window.locator('[data-testid="topbar"] .chat-header__title')).toHaveText(title);
    await expect(tab(window, "Implementer")).toHaveAttribute("aria-selected", "true");
    await expect(tablist(window).locator('[aria-selected="false"]')).toHaveCount(
      (await tablist(window).getByRole("tab").count()) - 1,
    );
    await expect(readOnly(window)).toBeVisible();
    const active = window.locator(".session-row--active");
    await expect(active).toHaveCount(1);
    await expect(active).toHaveAttribute("data-session-id", lead.sessionId);
  } finally {
    await rig.close();
  }
});

test("a worker and a helper are read-only, and chat with lead returns", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-readonly", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    const helper = await child(rig, lead, "Read the parser docs and report back.");
    const helperTitle = await sessionTitle(window, helper);

    const expectReadOnly = async () => {
      const readOnlyBox = readOnly(window);
      await expect(readOnlyBox).toBeVisible();
      await expect(readOnlyBox).toContainText(READ_ONLY_NOTICE);
      const badges = readOnlyBox.locator(".model-selector__badge");
      expect(await badges.count()).toBeGreaterThan(0);
      for (const badge of await badges.all()) await expect(badge).toBeDisabled();
      await expect(readOnlyBox.locator(".context-meter")).toHaveCount(1);
      await expect(readOnlyBox.getByRole("button", { name: "Chat with Lead" })).toBeVisible();
      await expect(window.getByTestId("composer")).toHaveCount(0);
      await expect(window.getByTestId("send")).toHaveCount(0);
      await expect(window.locator("footer.composer textarea")).toHaveCount(0);
      await expect(window.locator("footer.composer input")).toHaveCount(0);
      await expect(window.locator('footer.composer [contenteditable="true"]')).toHaveCount(0);
      for (const name of ["Attach files", "Send message", "Stop run"]) {
        await expect(window.getByRole("button", { name, exact: true })).toHaveCount(0);
      }
      const enabled = await readOnlyBox.locator("button:not([disabled])").evaluateAll((nodes) =>
        nodes.map((node) => ({
          chat: node.textContent?.trim() === "Chat with Lead",
          ring: node.classList.contains("context-meter__ring"),
        })),
      );
      expect(enabled.every((item) => item.chat || item.ring)).toBe(true);
    };

    await tab(window, "Implementer").click();
    await expectReadOnly();
    await tab(window, helperTitle).click();
    await expect.poll(async () => (await selectedRef(window)).sessionId).toBe(helper.sessionId);
    await expectReadOnly();

    await window.getByRole("button", { name: "Chat with Lead" }).click();
    await expect.poll(async () => (await selectedRef(window)).sessionId).toBe(lead.sessionId);
    await expect(tab(window, "Lead")).toHaveAttribute("aria-selected", "true");
    await expect(readOnly(window)).toHaveCount(0);
    await expect(window.getByTestId("composer")).toBeVisible();
    await expect(window.getByTestId("composer")).toBeEditable();
  } finally {
    await rig.close();
  }
});

test("a plain thread and its child", async () => {
  test.setTimeout(240_000);
  const plain = await makeProject("task-pills-plain", false);
  const spec = await makeProject("task-pills-spec", true);
  const rig = await startRig(plain, replyByFirstMessage(), [spec]);
  const { window } = rig;
  try {
    await startThreadFromSurface(window, { prompt: "Hello" });
    await waitForReplies(window, 1);
    const parent = await selectedRef(window);
    await expectPlainComposer(window);
    const childThread = await child(rig, parent, "Say hello.");

    const parentKey = `${parent.workspaceId}:${parent.sessionId}`;
    await window.getByRole("button", { name: /^Expand children of/ }).click();
    const childRow = window.locator(`.session-row[data-session-id="${childThread.sessionId}"]`);
    await expect(childRow).toHaveAttribute("data-parent-thread", parentKey);
    await childRow.locator(".session-row__select").click();
    await expect
      .poll(async () => (await selectedRef(window)).sessionId)
      .toBe(childThread.sessionId);
    await expectPlainComposer(window);

    await window
      .locator(`.session-row[data-session-id="${parent.sessionId}"] .session-row__select`)
      .click();
    await expect.poll(async () => (await selectedRef(window)).sessionId).toBe(parent.sessionId);
    await expectPlainComposer(window);
    await window.getByTestId("composer").click();
    await window.keyboard.type("Again");
    await window.keyboard.press("Enter");
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(2, { timeout: 60_000 });

    await startThreadFromSurface(window, {
      prompt: "Local chat",
      workspaceName: "task-pills-spec",
    });
    await waitForReplies(window, 1);
    await expectPlainComposer(window);
  } finally {
    await rig.close();
  }
});

test("only the lead's row shows", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-sidebar", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    const implementer = await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    const helper = await child(rig, lead, "Read the parser docs and report back.");
    await window.evaluate(
      (target) => globalThis.window.piApp!.setSessionPinned(target, true),
      implementer,
    );
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces
          .find((workspace) => workspace.id === implementer.workspaceId)
          ?.sessions.find((session) => session.id === implementer.sessionId)?.pinnedAt;
      })
      .toBeTruthy();
    await window.evaluate((target) => globalThis.window.piApp!.archiveSession(target), helper);
    const toggle = window.locator(".archived-thread-group__toggle");
    if ((await toggle.count()) > 0 && (await toggle.getAttribute("aria-expanded")) !== "true") {
      await toggle.click();
    }

    const check = async () => {
      for (const ref of [implementer, helper]) {
        await expect(
          window.locator(`.session-row[data-session-id="${ref.sessionId}"]`),
        ).toHaveCount(0);
      }
      await expect(window.locator(`.session-row[data-session-id="${lead.sessionId}"]`)).toHaveCount(
        1,
      );
      await expect(window.locator(".pinned-thread-group .session-row")).toHaveCount(0);
      await expect(window.getByRole("button", { name: /^Expand children of/ })).toHaveCount(0);
    };
    await window.evaluate(() => globalThis.window.piApp!.setThreadGrouping("workspace"));
    await expect(window.locator(".session-row").first()).toBeVisible();
    await check();
    await window.evaluate(() => globalThis.window.piApp!.setThreadGrouping("time"));
    await expect(window.locator(".session-row").first()).toBeVisible();
    await check();
  } finally {
    await rig.close();
  }
});

test("pills show each thread's vendor mark", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(
    await makeProject("task-pills-marks", true),
    replyByFirstMessage(),
    undefined,
    true,
  );
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    const implementer = await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    const helper = await child(rig, lead, "Read the parser docs and report back.");
    await window.evaluate(
      ([workspaceId, sessionId]) =>
        globalThis.window.piApp!.setSessionModel(workspaceId!, sessionId!, "openai", "gpt-5"),
      [implementer.workspaceId, implementer.sessionId],
    );
    const marks = (name: string) => tab(window, name).locator('[role="img"]');
    await expect(marks("Implementer")).toHaveCount(1);
    await expect(marks("Implementer")).toHaveAttribute("aria-label", "OpenAI model");
    await expect(marks("Implementer").locator("path")).toHaveCount(1);
    await expect(marks("Implementer").locator("path")).toHaveAttribute("d", OPENAI_LOGO_PATH);
    const helperTab = tablist(window).locator(`[data-session-id="${helper.sessionId}"]`);
    await expect(helperTab.locator('[role="img"]')).toHaveCount(1);
    await expect(helperTab.locator('[role="img"]')).toHaveAttribute("aria-label", "Model");
    await expect(marks("Lead")).toHaveCount(0);
  } finally {
    await rig.close();
  }
});

test("thread actions offer no rename for a worker", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-rename", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    const rename = window.getByRole("button", { name: "Rename thread" });
    const open = async () => {
      await window.getByRole("button", { name: "Thread actions" }).click();
      await expect(window.getByRole("button", { name: "Pin thread" })).toBeVisible();
    };
    await tab(window, "Implementer").click();
    await expect(readOnly(window)).toBeVisible();
    await open();
    await expect(rename).toHaveCount(0);
    await window.keyboard.press("Escape");
    await expect(window.getByRole("button", { name: "Pin thread" })).toHaveCount(0);
    await tab(window, "Lead").click();
    await expect(window.getByTestId("composer")).toBeVisible();
    await open();
    await expect(rename).toHaveCount(1);
  } finally {
    await rig.close();
  }
});

test("a worker's question card is answerable from its pill", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-question", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    const implementer = await child(rig, lead, "Role: implementer | Effort: low | Task: Ship it");
    await askWithRecord(rig.harness, implementer, {
      kind: "select",
      requestId: "keep-or-drop",
      title: "Keep or drop?",
      options: ["Keep", "Drop"],
    });
    await expect(tab(window, "Implementer")).toHaveAttribute("data-indicator", "waiting");
    await installIpcInvokeControl(rig.harness, desktopIpc.respondToHostUiRequest, {
      mode: "passthrough",
    });
    await tab(window, "Implementer").click();
    const card = window.locator("[data-question-card]");
    await expect(card).toHaveCount(1);
    await expect(card).toBeVisible();
    const cardBox = await box(card);
    const readOnlyBox = await box(readOnly(window));
    expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(readOnlyBox.y);
    await card.getByRole("checkbox", { name: "Drop", exact: true }).click();
    await expect(card).toHaveCount(0);
    const calls = await readMainIpcCallArgs(rig.harness, desktopIpc.respondToHostUiRequest);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([
      implementer.workspaceId,
      implementer.sessionId,
      { requestId: "keep-or-drop", value: "Drop" },
    ]);
    await expect(tab(window, "Implementer")).toHaveAttribute("data-indicator", "none");
    await expect(readOnly(window)).toBeVisible();
    await expect(window.getByTestId("composer")).toHaveCount(0);
  } finally {
    await rig.close();
  }
});

test("a babysitter shows the CI ring and the moon", async () => {
  test.setTimeout(240_000);
  const rig = await startRig(await makeProject("task-pills-quiet", true));
  const { window } = rig;
  try {
    const lead = await startTaskThread(window);
    const babysitter = await child(rig, lead, "Role: babysitter | Effort: low | Task: Ship it");
    const babysitterPill = tab(window, "PR Babysitter");
    const leadPill = tab(window, "Lead");
    const leadRow = window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);

    const created = await window.evaluate(
      (target) =>
        globalThis.window.piApp!.createScheduledTask({
          title: "Check the PR",
          instruction: "Check the pull request",
          schedule: { kind: "interval", everyMs: 600_000 },
          target: { kind: "existing-thread", ...target },
        }),
      babysitter,
    );
    const taskId = created.scheduledTasks[0]!.id;

    await expect(babysitterPill).toHaveAttribute("data-indicator", "sleeping");
    const moon = babysitterPill.locator(".task-pill__status--sleeping");
    await expect(moon).toHaveCount(1);
    await expect(moon).toBeVisible();
    await expect(moon).toHaveAttribute("title", /^Sleeping - wakes /);
    await expect(leadRow).toHaveAttribute("data-sidebar-indicator", "sleeping");
    const rowMoon = leadRow.locator(".session-row__status--sleeping");
    await expect(rowMoon).toHaveCount(1);
    await expect(rowMoon).toBeVisible();
    await expect(rowMoon).toHaveClass(/session-row__status--rolled-up/);
    await expect(rowMoon).toHaveAttribute("title", /^A child thread is sleeping - wakes /);

    await window.evaluate(
      (target) => globalThis.window.piApp!.renameSession(target, "[CI] Ship it"),
      lead,
    );
    await expect(babysitterPill).toHaveAttribute("data-indicator", "ci");
    const ring = babysitterPill.locator(".task-pill__status--ci");
    await expect(ring).toHaveAttribute("title", /^Waiting for CI checks - next check /);
    await expect(leadPill).toHaveAttribute("data-indicator", "ci");
    await expect(leadPill.locator(".task-pill__status--ci")).toHaveAttribute(
      "title",
      "Waiting for CI checks",
    );
    await expect(leadRow).toHaveAttribute("data-sidebar-indicator", "ci");
    await expect(leadRow).toHaveAttribute("data-ci-source", "own");
    expect(await ring.evaluate((node) => getComputedStyle(node).borderTopStyle)).toBe("dashed");

    await window.evaluate(
      (id) => globalThis.window.piApp!.updateScheduledTask(id, { status: "paused" }),
      taskId,
    );
    await expect(babysitterPill).toHaveAttribute("data-indicator", "none");
    await expect(leadRow).toHaveAttribute("data-sidebar-indicator", "ci");
  } finally {
    await rig.close();
  }
});
