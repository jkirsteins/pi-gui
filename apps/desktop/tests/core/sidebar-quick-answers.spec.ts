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

const run = promisify(execFile);
const MERGE_QUESTION = "PR #21 is ready. Merge it?";
const ARCHIVE_QUESTION = "Task done. Archive this thread?";
const APPROVAL = "The user approved merging PR #21 from the merge card. Merge it now.";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread. Each
// call logs the last message the model received. The reply to the merge approval waits until the
// release file exists.
const providerSource = (logPath: string, releasePath: string) => String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { appendFileSync, existsSync } from "node:fs";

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
        const wait = () => (existsSync(${JSON.stringify(releasePath)}) ? finish() : setTimeout(wait, 50));
        wait();
      } else {
        finish();
      }
      return stream;
    },
  });
}
`;

const QUESTIONS = { monitor: MERGE_QUESTION, done: ARCHIVE_QUESTION } as const;

async function launchLead(stage: "monitor" | "done", options: { quickAnswers: boolean }) {
  const question = QUESTIONS[stage];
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
  const pr = { number: 21, state: "OPEN", isDraft: false, mergeable: "MERGEABLE" };
  await writeFile(
    join(bin, "gh"),
    `#!/bin/sh\necho '${JSON.stringify({ ...pr, statusCheckRollup: [] })}'\n`,
  );
  await chmod(join(bin, "gh"), 0o755);

  const modelLog = join(userDataDir, "model.log");
  const releasePath = join(userDataDir, "release");
  await writeProjectExtension(worktree, "a-provider.ts", providerSource(modelLog, releasePath));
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
  return {
    harness,
    window,
    card,
    lead,
    row,
    quickAnswer,
    groupInRow,
    stateFile,
    readTaskState,
    modelInputs,
    releaseReply,
  };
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

async function archivedAtOf(window: Page, sessionId: string): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === sessionId)?.archivedAt;
}

async function turnOnQuickAnswers(window: Page): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  const surface = window.getByTestId("settings-surface");
  await expect(surface).toBeVisible();
  await surface
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Experimental features" })
    .click();
  const toggle = surface.getByRole("switch", { name: "Answer simple questions from the sidebar" });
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
    await expect(groupInRow.getByRole("button")).toHaveText(["Merge", "Not yet"]);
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
    await groupInRow.getByRole("button", { name: "Merge", exact: true }).focus();
    expect(await matches(":focus-within")).toBe(true);
  } finally {
    await harness.close();
  }
});

test("merge from the sidebar sends merge-approved and closes the card", async () => {
  test.setTimeout(120_000);
  const {
    harness,
    window,
    lead,
    row,
    groupInRow,
    stateFile,
    readTaskState,
    modelInputs,
    releaseReply,
  } = await launchLead("monitor", { quickAnswers: true });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    const [answeredId] = await pendingDialogIds(window);
    // As the lead's set_stage does when it merges.
    await writeFile(stateFile, JSON.stringify({ ...(await readTaskState()), stage: "done" }));
    await groupInRow.getByRole("button", { name: "Merge", exact: true }).click();

    await expect
      .poll(async () => (await modelInputs()).at(1))
      .toEqual({ role: "user", text: APPROVAL });
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expect(groupInRow).toHaveAccessibleName(`${MERGE_QUESTION} Merging...`);
    await expect(groupInRow).toHaveAttribute("aria-busy", "true");
    const merge = groupInRow.getByRole("button", { name: "Merge", exact: true });
    const notYet = groupInRow.getByRole("button", { name: "Not yet", exact: true });
    await expect(merge).toHaveAttribute("aria-pressed", "true");
    await expect(merge).toBeDisabled();
    await expect(notYet).toBeDisabled();
    await expectProgress(groupInRow, "Merging...");
    await expect(row.locator(".session-row__stage")).toHaveText("Merged");
    await expectProgress(groupInRow, "Merging...");

    await recordRowStates(window, lead.sessionId);
    await releaseReply();
    await expect(groupInRow).toHaveAccessibleName(ARCHIVE_QUESTION);
    await expect(groupInRow.getByRole("button")).toHaveText(["Archive task", "Keep open"]);
    await expect(
      groupInRow.getByRole("button", { name: "Archive task", exact: true }),
    ).toBeEnabled();
    await expect(groupInRow.getByRole("button", { name: "Keep open", exact: true })).toBeEnabled();
    await expect(row.locator(".session-row__stage")).toHaveText("Merged");
    await expect(row).not.toContainText("Merging...");
    expect(await pendingDialogIds(window)).not.toContain(answeredId);
    expect(await readRowStates(window)).toEqual([
      `Merged|${MERGE_QUESTION} Merging...|true|Merging...`,
      `Merged|${ARCHIVE_QUESTION}||`,
    ]);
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

test("a press on a quick answer does not answer the card that replaces it", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, groupInRow } = await launchLead("monitor", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    const [answeredId] = await pendingDialogIds(window);
    await expect(groupInRow).toHaveAttribute("data-request-id", answeredId!);
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], hold: true });

    const merge = groupInRow.getByRole("button", { name: "Merge", exact: true });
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
          options: ["Merge", "Not yet"],
          quickAnswer: true,
        },
      },
    ]);
    await expect(groupInRow).toHaveAttribute("data-request-id", "replacement");
    await window.mouse.up();
    await groupInRow.getByRole("button", { name: "Not yet", exact: true }).click();

    const responses = async () =>
      (await readMainIpcCallArgs(harness, desktopIpc.answerQuickQuestion)).map((args) => args[2]);
    await expect.poll(responses).toContainEqual({ requestId: "replacement", value: "Not yet" });
    expect(await responses()).toEqual([{ requestId: "replacement", value: "Not yet" }]);
    await releaseMainIpc(harness, desktopIpc.answerQuickQuestion);
  } finally {
    await harness.close();
  }
});

test("archive task from the sidebar archives the lead", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, row, quickAnswer, groupInRow } = await launchLead("done", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(quickAnswer).toHaveCount(1);
    await expect(groupInRow).toBeVisible();
    await expect(groupInRow).toHaveAccessibleName(ARCHIVE_QUESTION);
    await expect(groupInRow.getByRole("button")).toHaveText(["Archive task", "Keep open"]);

    await holdTaskArchive(harness);
    await groupInRow.getByRole("button", { name: "Archive task", exact: true }).click();
    await expect.poll(() => pendingDialogCount(window)).toBe(0);

    await expect(groupInRow).toHaveAccessibleName(`${ARCHIVE_QUESTION} Archiving...`);
    await expect(groupInRow).toHaveAttribute("aria-busy", "true");
    await expect(
      groupInRow.getByRole("button", { name: "Archive task", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      groupInRow.getByRole("button", { name: "Archive task", exact: true }),
    ).toBeDisabled();
    await expect(groupInRow.getByRole("button", { name: "Keep open", exact: true })).toBeDisabled();
    await expectProgress(groupInRow, "Archiving...");
    expect(await archivedAtOf(window, lead.sessionId)).toBeFalsy();

    await recordRowStates(window, lead.sessionId);
    await releaseTaskArchive(harness);
    await expect.poll(() => archivedAtOf(window, lead.sessionId)).toBeTruthy();
    await expect(row).toHaveCount(0);
    const states = await readRowStates(window);
    expect(states).toHaveLength(2);
    expect(states[0]).toMatch(
      new RegExp(
        `\\|${ARCHIVE_QUESTION.replace("?", "\\?")} Archiving\\.\\.\\.\\|true\\|Archiving\\.\\.\\.$`,
      ),
    );
    expect(states[1]).toBe("absent");
    await expectNewThreadScreen(window);
  } finally {
    await harness.close();
  }
});

test("keep open from the sidebar shows its answer until the card closes", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, row, groupInRow, readTaskState } = await launchLead("done", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    await slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], holdReply: true });
    await groupInRow.getByRole("button", { name: "Keep open", exact: true }).click();

    await waitForMainIpcCalls(harness, desktopIpc.answerQuickQuestion, 1);
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expect(groupInRow).toHaveAccessibleName(`${ARCHIVE_QUESTION} Answering...`);
    await expect(groupInRow).toHaveAttribute("aria-busy", "true");
    await expect(
      groupInRow.getByRole("button", { name: "Keep open", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(groupInRow.getByRole("button", { name: "Keep open", exact: true })).toBeDisabled();
    await expect(
      groupInRow.getByRole("button", { name: "Archive task", exact: true }),
    ).toBeDisabled();
    await expectProgress(groupInRow, "Answering...");

    await recordRowStates(window, lead.sessionId);
    await releaseMainIpc(harness, desktopIpc.answerQuickQuestion);
    await expect(groupInRow).toHaveCount(0);
    await expect(row).toHaveCount(1);
    await expect(row).not.toContainText("Answering...");
    const states = await readRowStates(window);
    expect(states).toHaveLength(2);
    expect(states[0]).toMatch(
      new RegExp(
        `\\|${ARCHIVE_QUESTION.replace("?", "\\?")} Answering\\.\\.\\.\\|true\\|Answering\\.\\.\\.$`,
      ),
    );
    expect(states[1]).toMatch(/\|\|\|$/);
    await expect.poll(async () => (await readTaskState()).archiveOffer).toBe("kept");
    expect(await archivedAtOf(window, lead.sessionId)).toBeFalsy();
  } finally {
    await harness.close();
  }
});

test("a failed archive from the sidebar shows the failure and the question again", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, row, groupInRow } = await launchLead("done", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    const [firstId] = await pendingDialogIds(window);
    await holdTaskArchive(harness);
    const archive = groupInRow.getByRole("button", { name: "Archive task", exact: true });
    await archive.click();
    await expect(groupInRow).toHaveAttribute("aria-busy", "true");
    await expectProgress(groupInRow, "Archiving...");

    await releaseTaskArchive(harness, "forced archive failure");
    await expect(groupInRow).toHaveAccessibleName(ARCHIVE_QUESTION);
    await expect(groupInRow).not.toHaveAttribute("data-request-id", firstId!);
    await expect(archive).toBeEnabled();
    await expect(groupInRow.getByRole("button", { name: "Keep open", exact: true })).toBeEnabled();
    await expect(groupInRow.locator("xpath=following-sibling::*[1][@role='alert']")).toContainText(
      "forced archive failure",
    );
    expect(await archivedAtOf(window, lead.sessionId)).toBeFalsy();

    await archive.click();
    await expect.poll(() => archivedAtOf(window, lead.sessionId)).toBeTruthy();
    await expect(row).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a runtime failure of a sidebar answer keeps the card and asks again", async () => {
  test.setTimeout(120_000);
  const { harness, window, groupInRow, readTaskState } = await launchLead("done", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(groupInRow).toBeVisible();
    const [firstId] = await pendingDialogIds(window);
    await failNextRuntimeAnswer(harness, "forced runtime failure");
    const keep = groupInRow.getByRole("button", { name: "Keep open", exact: true });
    await keep.click();

    await expect(groupInRow.locator("xpath=following-sibling::*[1][@role='alert']")).toContainText(
      "forced runtime failure",
    );
    expect(await pendingDialogIds(window)).toEqual([firstId]);
    await expect(groupInRow).toHaveAccessibleName(ARCHIVE_QUESTION);
    await expect(groupInRow).toHaveAttribute("data-request-id", firstId!);
    await expect(keep).toBeEnabled();
    await expect(
      groupInRow.getByRole("button", { name: "Archive task", exact: true }),
    ).toBeEnabled();

    await keep.click();
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expect(groupInRow).toHaveCount(0);
    await expect.poll(async () => (await readTaskState()).archiveOffer).toBe("kept");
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
      name: "Answer simple questions from the sidebar",
    });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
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
