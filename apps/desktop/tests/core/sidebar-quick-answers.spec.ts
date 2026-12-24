import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { desktopIpc } from "../../contracts/ipc";
import {
  chooseThreadGrouping,
  type DesktopHarness,
  desktopShortcut,
  emitTestSessionEventsInOnePublish,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  openNewThread,
  readMainIpcCallArgs,
  releaseMainIpc,
  seedAgentDir,
  slowMainIpc,
  startThreadFromSurface,
  waitForMainIpcCalls,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";

const run = promisify(execFile);
const MERGE_QUESTION = "PR #21 is ready. Merge it?";
const MERGE_OPTIONS = ["Merge and archive", "Merge, keep open", "Not yet"];
const APPROVAL = "The user approved merging PR #21 from the merge card. Merge it now.";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread. Each
// call logs the last message the model received. The reply to the merge approval waits until the
// release file exists, then writes the merged file and calls set_stage done. The reply after the
// set_stage result waits until the `.final` release file exists.
const providerSource = (logPath: string, releasePath: string, mergedPath: string) => String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";

let replies = 0;

function lastText(message) {
  if (typeof message?.content === "string") return message.content;
  return (message?.content ?? []).map((part) => part.text ?? "").join("");
}

export default function scriptedProvider(pi) {
  pi.registerProvider("sidebar-quick-answers-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "sidebar-quick-answers-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context) {
      replies += 1;
      const last = context.messages.at(-1);
      appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ role: last?.role, text: lastText(last) }) + "\n");
      const text = "Reply " + replies + ".";
      const message = {
        role: "assistant",
        content: [{ type: "text", text }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      const finish = () => {
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
        stream.push({ type: "done", reason: "stop", message });
      };
      if (lastText(last).includes(${JSON.stringify(APPROVAL)})) {
        // The lead merges (the fake gh now reports the PR as merged) and moves the task to done.
        const toolMessage = {
          ...message,
          content: [{ type: "toolCall", id: "done-" + replies, name: "set_stage", arguments: { stage: "done", summary: "Merged PR #21." } }],
          stopReason: "toolUse",
        };
        const callTool = () => {
          writeFileSync(${JSON.stringify(mergedPath)}, "");
          stream.push({ type: "start", partial: { ...toolMessage, content: [] } });
          stream.push({ type: "done", reason: "toolUse", message: toolMessage });
        };
        const wait = () => (existsSync(${JSON.stringify(releasePath)}) ? callTool() : setTimeout(wait, 50));
        wait();
      } else if (last?.role === "toolResult" && last.toolName === "set_stage") {
        // The lead's last reply of the merge turn waits too, so the test sees the lead still running.
        const waitFinal = () => (existsSync(${JSON.stringify(releasePath)} + ".final") ? finish() : setTimeout(waitFinal, 50));
        waitFinal();
      } else {
        finish();
      }
      return stream;
    },
  });
}
`;

async function launchLead(stage: "monitor", options: { quickAnswers: boolean }) {
  const question = MERGE_QUESTION;
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("sidebar-quick-answers");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage, taskName: "Quick task", change: "quick-task" }),
  );

  // A fake `gh` first on PATH: the lifecycle plugin's readiness check sees a ready PR #21.
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  const mergedPath = join(userDataDir, "release.merged");
  const pr = { number: 21, state: "OPEN", isDraft: false, mergeable: "MERGEABLE" };
  const prJson = (state: string) => JSON.stringify({ ...pr, state, statusCheckRollup: [] });
  await writeFile(
    join(bin, "gh"),
    `#!/bin/sh\nif [ -f '${mergedPath}' ]; then echo '${prJson("MERGED")}'; else echo '${prJson("OPEN")}'; fi\n`,
  );
  await chmod(join(bin, "gh"), 0o755);

  const modelLog = join(userDataDir, "model.log");
  const releasePath = join(userDataDir, "release");
  await writeProjectExtension(
    worktree,
    "a-provider.ts",
    providerSource(modelLog, releasePath, mergedPath),
  );
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "sidebar-quick-answers-test",
      defaultModel: "scripted",
      enabledModels: ["sidebar-quick-answers-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [worktree],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` },
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, worktree);
  await startThreadFromSurface(window, { prompt: "How is the task?" });
  const card = window.getByRole("region", { name: question });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const state = await getDesktopState(window);
  const lead: SessionRef = {
    workspaceId: state.selectedWorkspaceId,
    sessionId: state.selectedSessionId,
  };
  if (options.quickAnswers) await turnOnQuickAnswers(window);
  const modelInputs = async () =>
    (await readFile(modelLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { role?: string; text: string });
  const row = window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);
  const quickAnswer = window.locator(".sidebar").getByRole("group", { name: question });
  const groupInRow = row.getByRole("group");
  const stateFile = join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json");
  const readTaskState = async () =>
    JSON.parse(await readFile(stateFile, "utf8")) as Record<string, unknown>;
  const releaseReply = () => writeFile(releasePath, "");
  const releaseFinalReply = () => writeFile(`${releasePath}.final`, "");
  return {
    harness,
    window,
    card,
    lead,
    row,
    quickAnswer,
    groupInRow,
    readTaskState,
    modelInputs,
    releaseReply,
    releaseFinalReply,
  };
}

async function turnOnQuickAnswers(window: Page): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  const surface = window.getByTestId("settings-surface");
  await expect(surface).toBeVisible();
  await surface
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Experimental features" })
    .click();
  const toggle = surface.getByRole("switch", {
    name: "Answer simple questions from the sidebar and phone notifications",
  });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await window.keyboard.press("Escape");
  await expect(surface).toBeHidden();
}

async function pendingDialogIds(window: Page): Promise<string[]> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).flatMap((ui) =>
    ui.pendingDialogs.map((dialog) => dialog.requestId),
  );
}

async function pendingDialogCount(window: Page): Promise<number> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).reduce(
    (total, ui) => total + ui.pendingDialogs.length,
    0,
  );
}

type TestHooks = Record<string, (...args: unknown[]) => unknown>;

async function callMainHook(harness: DesktopHarness, name: string, ...args: unknown[]) {
  await harness.electronApp.evaluate(
    async (_electron, call) => {
      const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: TestHooks }).__PI_APP_TEST_HOOKS;
      const hook = hooks?.[call.name];
      if (!hook) throw new Error(`Test hook ${call.name} is unavailable`);
      await hook(...call.args);
    },
    { name, args },
  );
}

const holdTaskArchive = (harness: DesktopHarness) => callMainHook(harness, "holdTaskArchive");
const releaseTaskArchive = (harness: DesktopHarness, failWith?: string) =>
  callMainHook(harness, "releaseTaskArchive", failWith);
const failNextRuntimeAnswer = (harness: DesktopHarness, message: string) =>
  callMainHook(harness, "failNextRuntimeAnswer", message);
const taskArchiveHeld = (harness: DesktopHarness): Promise<boolean> =>
  harness.electronApp.evaluate(
    () =>
      (
        globalThis as { __PI_APP_TEST_HOOKS?: { taskArchiveHeld(): boolean } }
      ).__PI_APP_TEST_HOOKS?.taskArchiveHeld() ?? false,
  );

// Records the lead row's state on every DOM change: `absent`, or `badge|groupName|ariaBusy|statusText`.
async function recordRowStates(window: Page, sessionId: string): Promise<void> {
  await window.evaluate(`window.__progressTextShown = ${progressTextShown.toString()};`);
  await window.evaluate((id) => {
    const states: string[] = [];
    (window as unknown as { __rowStates: string[] }).__rowStates = states;
    const read = () => {
      const row = document.querySelector(`.session-row[data-session-id="${id}"]`);
      if (!row) return "absent";
      const group = row.querySelector('[role="group"]');
      return [
        row.querySelector(".session-row__stage")?.textContent ?? "",
        group?.getAttribute("aria-label") ?? "",
        group?.getAttribute("aria-busy") ?? "",
        (() => {
          const label = group?.querySelector(".action-indicator__label");
          return label &&
            (window as unknown as { __progressTextShown(el: Element): string }).__progressTextShown(
              label,
            ) === "shown"
            ? (label.textContent ?? "")
            : "";
        })(),
      ].join("|");
    };
    states.push(read());
    new MutationObserver(() => {
      const next = read();
      if (next !== states.at(-1)) states.push(next);
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  }, sessionId);
}

async function readRowStates(window: Page): Promise<string[]> {
  return window.evaluate(() => [
    ...((window as unknown as { __rowStates: string[] }).__rowStates ?? []),
  ]);
}

// Runs in the page: "shown", or the first reason the label's text cannot be seen.
function progressTextShown(label: Element): string {
  if (!label.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return "hidden";
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  // A colour the canvas cannot read keeps the transparent value, so it fails instead of passing.
  const alphaOf = (color: string) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "rgba(0, 0, 0, 0)";
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3]! / 255;
  };
  const style = getComputedStyle(label);
  let opacity = 1;
  for (let el: Element | null = label; el; el = el.parentElement) {
    opacity *= Number(getComputedStyle(el).opacity);
  }
  if (Math.min(alphaOf(style.color), alphaOf(style.webkitTextFillColor)) * opacity < 0.1) {
    return "transparent text";
  }
  const range = document.createRange();
  range.selectNodeContents(label);
  const text = range.getBoundingClientRect();
  if (text.width < 1 || text.height < 1) return "no text box";
  for (let el: Element | null = label; el; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (s.overflowX === "visible" && s.overflowY === "visible") continue;
    const box = el.getBoundingClientRect();
    if (
      text.left < box.left - 1 ||
      text.right > box.right + 1 ||
      text.top < box.top - 1 ||
      text.bottom > box.bottom + 1
    ) {
      return "clipped";
    }
  }
  if (text.left < 0 || text.top < 0 || text.right > innerWidth || text.bottom > innerHeight) {
    return "off screen";
  }
  for (let el: Element | null = label; el; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (s.filter !== "none" || s.clipPath !== "none" || s.maskImage !== "none") {
      return "visual effect";
    }
    if (el.classList.contains("session-row")) break;
  }
  return "shown";
}

const progressLabel = (group: Locator) => group.locator(".action-indicator__label");

async function expectProgress(group: Locator, text: string): Promise<void> {
  await expect(progressLabel(group)).toHaveText(text);
  await expect.poll(() => progressLabel(group).evaluate(progressTextShown)).toBe("shown");
}

// The recorded states are one step: each but the last shows the busy group with this progress
// text (the stage badge may change meanwhile), and the last is the final state.
function expectOneStep(states: readonly string[], progress: string, final: string | RegExp) {
  expect(states.length).toBeGreaterThanOrEqual(2);
  for (const state of states.slice(0, -1)) {
    const [, name, busy, text] = state.split("|");
    expect(name).toMatch(/ \S+\.\.\.$/);
    expect(busy).toBe("true");
    expect(text).toBe(progress);
  }
  const last = states.at(-1)!;
  if (typeof final === "string") expect(last).toBe(final);
  else expect(last).toMatch(final);
}

async function archivedAtOf(window: Page, sessionId: string): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === sessionId)?.archivedAt;
}

async function archivePendingOf(window: Page, sessionId: string): Promise<true | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === sessionId)?.archivePending;
}

async function expectNewThreadScreen(window: Page): Promise<void> {
  expect((await getDesktopState(window)).activeView).toBe("new-thread");
}

test("the quick answer is part of the thread row", async () => {
  test.setTimeout(120_000);
  const { harness, window, row, quickAnswer, groupInRow } = await launchLead("monitor", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(quickAnswer).toHaveCount(1);
    await expect(groupInRow).toBeVisible();
    await expect(groupInRow).toHaveAccessibleName(MERGE_QUESTION);
    await expect(groupInRow).toContainText(MERGE_QUESTION);
    await expect(groupInRow.getByRole("button")).toHaveText([
      "Merge and archive",
      "Merge, keep open",
      "Not yet",
    ]);
    const rowBox = (await row.boundingBox())!;
    const groupBox = (await groupInRow.boundingBox())!;
    const titleBox = (await row.locator(".session-row__title").boundingBox())!;
    const sidebarBox = (await window.locator(".sidebar").boundingBox())!;
    expect(groupBox.x).toBeGreaterThanOrEqual(rowBox.x);
    expect(groupBox.y).toBeGreaterThanOrEqual(rowBox.y);
    expect(groupBox.x + groupBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
    expect(groupBox.y + groupBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height);
    expect(groupBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
    for (const button of await groupInRow.getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(sidebarBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(sidebarBox.x + sidebarBox.width);
    }

    const background = () => row.evaluate((el) => getComputedStyle(el).backgroundColor);
    const matches = (selector: string) => row.evaluate((el, s) => el.matches(s), selector);
    await window.mouse.move(sidebarBox.x + sidebarBox.width + 40, sidebarBox.y + 10);
    expect(await matches(":hover")).toBe(false);
    const restBackground = await background();
    await row.locator(".session-row__title").hover();
    expect(await matches(":hover")).toBe(true);
    const titleBackground = await background();
    await groupInRow.locator(".session-row__quick-answer-question").hover();
    expect(await matches(":hover")).toBe(true);
    expect(await background()).toBe(titleBackground);
    expect(titleBackground).not.toBe(restBackground);

    await window.mouse.move(sidebarBox.x + sidebarBox.width + 40, sidebarBox.y + 10);
    expect(await matches(":focus-within")).toBe(false);
    await groupInRow.getByRole("button", { name: "Merge and archive", exact: true }).focus();
    expect(await matches(":focus-within")).toBe(true);
  } finally {
    await harness.close();
  }
});

async function statusOf(window: Page, sessionId: string): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === sessionId)?.status;
}

// The lead has called set_stage done and its last reply of the turn is held: it still runs.
async function expectLeadTurnHeldAfterDone(
  window: Page,
  sessionId: string,
  modelInputs: () => Promise<{ role?: string }[]>,
) {
  await expect.poll(async () => (await modelInputs()).at(-1)?.role).toBe("toolResult");
  expect(await statusOf(window, sessionId)).toBe("running");
}

async function expectHeldAnswer(group: Locator, chosen: string, name: string, progress: string) {
  await expect(group).toHaveAccessibleName(name);
  await expect(group).toHaveAttribute("aria-busy", "true");
  await expect(group.getByRole("button", { name: chosen, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(group.getByRole("button")).toHaveText(MERGE_OPTIONS);
  for (const option of MERGE_OPTIONS) {
    await expect(group.getByRole("button", { name: option, exact: true })).toBeDisabled();
  }
  await expectProgress(group, progress);
}

test("merge from the sidebar sends merge-approved and closes the card", async () => {
  test.setTimeout(120_000);
  const {
    harness,
    window,
    lead,
    row,
    groupInRow,
    readTaskState,
    modelInputs,
    releaseReply,
    releaseFinalReply,
  } = await launchLead("monitor", { quickAnswers: true });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    await groupInRow.getByRole("button", { name: "Merge, keep open", exact: true }).click();

    await expect
      .poll(async () => (await modelInputs()).at(1))
      .toEqual({ role: "user", text: APPROVAL });
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expectHeldAnswer(
      groupInRow,
      "Merge, keep open",
      `${MERGE_QUESTION} Merging...`,
      "Merging...",
    );

    await recordRowStates(window, lead.sessionId);
    await releaseReply();
    await expect.poll(async () => (await readTaskState()).stage).toBe("done");
    await expect(row.locator(".session-row__stage")).toHaveText("Merged");
    await expectLeadTurnHeldAfterDone(window, lead.sessionId, modelInputs);
    await expectHeldAnswer(
      groupInRow,
      "Merge, keep open",
      `${MERGE_QUESTION} Merging...`,
      "Merging...",
    );
    await releaseFinalReply();
    await expect.poll(() => statusOf(window, lead.sessionId)).not.toBe("running");
    await expect(groupInRow).toHaveCount(0);
    await expect(row).not.toContainText("Merging...");
    expectOneStep(await readRowStates(window), "Merging...", "Merged|||");
    expect(await archivedAtOf(window, lead.sessionId)).toBeFalsy();
    await expectNewThreadScreen(window);

    await row.locator(".session-row__select").click();
    const approval = window.getByTestId("timeline-custom-message").filter({
      has: window.locator(".timeline-item__custom-type", { hasText: "merge-approved" }),
    });
    await expect(approval).toHaveCount(1);
  } finally {
    await harness.close();
  }
});

test("merge and archive from the sidebar removes the row at once", async () => {
  test.setTimeout(120_000);
  const {
    harness,
    window,
    lead,
    row,
    groupInRow,
    readTaskState,
    modelInputs,
    releaseReply,
    releaseFinalReply,
  } = await launchLead("monitor", { quickAnswers: true });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    await holdTaskArchive(harness);
    await groupInRow.getByRole("button", { name: "Merge and archive", exact: true }).click();

    await expect
      .poll(async () => (await modelInputs()).at(1))
      .toEqual({ role: "user", text: APPROVAL });
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expect.poll(() => archivePendingOf(window, lead.sessionId)).toBe(true);
    await expect(row).toHaveCount(0);

    await releaseReply();
    await expect.poll(async () => (await readTaskState()).stage).toBe("done");
    await expectLeadTurnHeldAfterDone(window, lead.sessionId, modelInputs);
    await expect(row).toHaveCount(0);
    await releaseFinalReply();
    await expect.poll(() => taskArchiveHeld(harness)).toBe(true);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === lead.sessionId)?.status;
      })
      .not.toBe("running");
    expect(await archivedAtOf(window, lead.sessionId)).toBeFalsy();
    await expect(row).toHaveCount(0);

    await releaseTaskArchive(harness);
    await expect.poll(() => archivedAtOf(window, lead.sessionId)).toBeTruthy();
    expect(await archivePendingOf(window, lead.sessionId)).toBeUndefined();
    await expect(row).toHaveCount(0);
    await expectNewThreadScreen(window);
  } finally {
    await harness.close();
  }
});

test("merge and archive from the open lead moves the window off it", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, card, readTaskState, releaseReply, releaseFinalReply } =
    await launchLead("monitor", { quickAnswers: false });
  try {
    await holdTaskArchive(harness);
    await answerCard(window, "Merge and archive", undefined, card);
    await expect.poll(() => archivePendingOf(window, lead.sessionId)).toBe(true);
    await expect.poll(async () => (await getDesktopState(window)).selectedSessionId).toBe("");

    await releaseReply();
    await expect.poll(async () => (await readTaskState()).stage).toBe("done");
    await releaseFinalReply();
    await expect.poll(() => taskArchiveHeld(harness)).toBe(true);
    expect((await getDesktopState(window)).selectedSessionId).toBe("");
    expect(await archivePendingOf(window, lead.sessionId)).toBe(true);

    await releaseTaskArchive(harness);
    await expect.poll(() => archivedAtOf(window, lead.sessionId)).toBeTruthy();
  } finally {
    await harness.close();
  }
});

test("not yet from the sidebar shows its answer until the card closes", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, row, groupInRow, modelInputs } = await launchLead("monitor", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], holdReply: true });
    await groupInRow.getByRole("button", { name: "Not yet", exact: true }).click();

    await waitForMainIpcCalls(harness, desktopIpc.answerQuestionCard, 1);
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expectHeldAnswer(groupInRow, "Not yet", `${MERGE_QUESTION} Answering...`, "Answering...");

    await recordRowStates(window, lead.sessionId);
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
    await expect(groupInRow).toHaveCount(0);
    await expect(row).toHaveCount(1);
    await expect(row).not.toContainText("Answering...");
    expectOneStep(await readRowStates(window), "Answering...", /^[^|]*\|\|\|$/);
    expect(await modelInputs()).toHaveLength(1);
  } finally {
    await harness.close();
  }
});

test("a press on a quick answer does not answer the card that replaces it", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, groupInRow } = await launchLead("monitor", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    const [answeredId] = await pendingDialogIds(window);
    await expect(groupInRow).toHaveAttribute("data-request-id", answeredId!);
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuestionCard], hold: true });

    const merge = groupInRow.getByRole("button", { name: "Merge and archive", exact: true });
    const box = (await merge.boundingBox())!;
    await window.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await window.mouse.down();
    const timestamp = new Date().toISOString();
    await emitTestSessionEventsInOnePublish(harness, [
      {
        type: "hostUiRequest",
        sessionRef: lead,
        timestamp,
        request: { kind: "dismiss", requestId: answeredId! },
      },
      {
        type: "hostUiRequest",
        sessionRef: lead,
        timestamp,
        request: {
          kind: "select",
          requestId: "replacement",
          title: MERGE_QUESTION,
          options: ["Merge and archive", "Merge, keep open", "Not yet"],
          quickAnswer: true,
        },
      },
    ]);
    await expect(groupInRow).toHaveAttribute("data-request-id", "replacement");
    await window.mouse.up();
    await groupInRow.getByRole("button", { name: "Not yet", exact: true }).click();

    const responses = async () =>
      (await readMainIpcCallArgs(harness, desktopIpc.answerQuestionCard)).map((args) => args[2]);
    const answer = { requestId: "replacement", option: "Not yet", untilOutcome: true };
    await expect.poll(responses).toContainEqual(answer);
    expect(await responses()).toEqual([answer]);
    await releaseMainIpc(harness, desktopIpc.answerQuestionCard);
  } finally {
    await harness.close();
  }
});

test("a runtime failure of a sidebar answer keeps the card and asks again", async () => {
  test.setTimeout(120_000);
  const { harness, window, groupInRow } = await launchLead("monitor", { quickAnswers: true });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    const [firstId] = await pendingDialogIds(window);
    await failNextRuntimeAnswer(harness, "forced runtime failure");
    const notYet = groupInRow.getByRole("button", { name: "Not yet", exact: true });
    await notYet.click();

    await expect(groupInRow.locator("xpath=following-sibling::*[1][@role='alert']")).toContainText(
      "forced runtime failure",
    );
    await expect.poll(() => pendingDialogIds(window)).toEqual([firstId]);
    await expect(groupInRow).toHaveAccessibleName(MERGE_QUESTION);
    await expect(groupInRow).toHaveAttribute("data-request-id", firstId!);
    for (const button of await groupInRow.getByRole("button").all()) {
      await expect(button).toBeEnabled();
    }

    await notYet.click();
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expect(groupInRow).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a failed archive after merge and archive shows the failure in the row", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, row, groupInRow, releaseReply, releaseFinalReply } =
    await launchLead("monitor", { quickAnswers: true });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    await holdTaskArchive(harness);
    await groupInRow.getByRole("button", { name: "Merge and archive", exact: true }).click();
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await releaseReply();
    await releaseFinalReply();
    await expect.poll(() => taskArchiveHeld(harness)).toBe(true);
    await expect(row).toHaveCount(0);

    await releaseTaskArchive(harness, "forced archive failure");
    await expect(row.getByRole("alert")).toContainText("forced archive failure");
    await expect(groupInRow).toHaveCount(0);
    await expect(row).toHaveCount(1);
    await expect(row.locator(".session-row__stage")).toHaveText("Merged");
    await expect(row).not.toContainText("Merging and archiving...");
    expect(await archivedAtOf(window, lead.sessionId)).toBeFalsy();
  } finally {
    await harness.close();
  }
});

test("the quick answer is hidden for the open thread and in a collapsed folder", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, card, row, quickAnswer, groupInRow } = await launchLead(
    "monitor",
    { quickAnswers: true },
  );
  try {
    await chooseThreadGrouping(window, "workspace");
    await expect(card).toBeVisible();
    await expect(quickAnswer).toHaveCount(0);

    // A second thread in the folder keeps the folder collapsible while the lead is pinned. Its
    // own merge card is dismissed so only the lead has a quick answer.
    await startThreadFromSurface(window, { prompt: "Another thread" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(card).toHaveCount(0);

    await openNewThread(window);
    await expect(quickAnswer).toHaveCount(1);
    await expect(groupInRow).toBeVisible();
    await expect(groupInRow).toHaveAccessibleName(MERGE_QUESTION);

    await row.hover();
    await row.getByRole("button", { name: /^Pin / }).click();
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === lead.sessionId)?.pinnedAt;
      })
      .toBeTruthy();

    const folder = window.locator(
      `.workspace-group[data-workspace-id="${lead.workspaceId}"] .workspace-row__select`,
    );
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "false");

    await slowMainIpc(harness, { channels: [desktopIpc.setSessionPinned], hold: true });
    await row.hover();
    await row.getByRole("button", { name: /^Unpin / }).click();
    await waitForMainIpcCalls(harness, desktopIpc.setSessionPinned, 1);
    // The row stays listed in the collapsed folder for its action feedback.
    const listedRow = window.locator(
      `.workspace-group[data-workspace-id="${lead.workspaceId}"] .session-row[data-session-id="${lead.sessionId}"]`,
    );
    await expect(listedRow).toHaveCount(1);
    await expect(listedRow.getByRole("status", { name: /^Unpinning/ })).toBeVisible();
    await expect(quickAnswer).toHaveCount(0);

    await releaseMainIpc(harness, desktopIpc.setSessionPinned);
    await expect(row).toHaveCount(0);
    await expect(quickAnswer).toHaveCount(0);

    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await expect(quickAnswer).toHaveCount(1);
    await expect(groupInRow).toBeVisible();
    await expect(groupInRow).toHaveAccessibleName(MERGE_QUESTION);

    await row.locator(".session-row__select").click();
    await expect(card).toBeVisible();
    await expect(quickAnswer).toHaveCount(0);
    expect(await pendingDialogCount(window)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("with the switch off a pending merge card stays out of the sidebar", async () => {
  test.setTimeout(120_000);
  const { harness, window, row, quickAnswer, groupInRow } = await launchLead("monitor", {
    quickAnswers: false,
  });
  try {
    await openNewThread(window);
    await expect(row).toHaveAttribute("data-sidebar-indicator", "waiting");
    await expect(quickAnswer).toHaveCount(0);

    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    const nav = surface.getByRole("navigation", { name: "Settings sections" });
    for (const word of ["quick", "answers"]) {
      await surface.getByLabel("Search settings").fill(word);
      await expect(nav.getByRole("button")).toHaveText(["Experimental features"]);
    }
    await nav.getByRole("button", { name: "Experimental features" }).click();
    const toggle = surface.getByRole("switch", {
      name: "Answer simple questions from the sidebar and phone notifications",
    });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    expect((await getDesktopState(window)).quickAnswers).toBe(true);
    await window.keyboard.press("Escape");
    await expect(surface).toBeHidden();
    // Closing Settings reopens the lead thread, whose own card shows instead.
    await openNewThread(window);
    await expect(quickAnswer).toHaveCount(1);
    await expect(groupInRow).toBeVisible();
    await expect(groupInRow).toHaveAccessibleName(MERGE_QUESTION);
  } finally {
    await harness.close();
  }
});
