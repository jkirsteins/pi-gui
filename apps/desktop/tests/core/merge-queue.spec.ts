import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  chooseThreadGrouping,
  type DesktopHarness,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";

const run = promisify(execFile);

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in each thread.
const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

let replies = 0;

export default function scriptedProvider(pi) {
  pi.registerProvider("merge-queue-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "merge-queue-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model) {
      replies += 1;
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
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
      stream.push({ type: "done", reason: "stop", message });
      return stream;
    },
  });
}
`;

// A fake `gh` that knows three pull requests: #21 and #22 of acme/widgets and #23 of acme/tools,
// all into jk, each ready with one passed check. The commit of #23 holds the base tip; the
// commits of #21 and #22 do not.
const FAKE_GH = String.raw`#!/bin/sh
number=""
case "$*" in
  "pr list"*) echo '[]'; exit 0 ;;
  "api repos/"*"/branches/"*) echo tip1; exit 0 ;;
  "api repos/"*"/compare/"*)
    case "$*" in *"...c-head"*) echo 0 ;; *) echo 5 ;; esac
    exit 0 ;;
  "pr view 21"*) number=21 ;;
  "pr view 22"*) number=22 ;;
  "pr view 23"*) number=23 ;;
  "pr view"*)
    case "$PWD" in *-a) number=21 ;; *-b) number=22 ;; *-c) number=23 ;; esac ;;
esac
check='[{"__typename":"CheckRun","name":"ci","status":"COMPLETED","conclusion":"SUCCESS"}]'
case "$number" in
  21) echo '{"number":21,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"a-head","url":"https://github.com/acme/widgets/pull/21","baseRefName":"jk","statusCheckRollup":'"$check"'}' ;;
  22) echo '{"number":22,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"b-head","url":"https://github.com/acme/widgets/pull/22","baseRefName":"jk","statusCheckRollup":'"$check"'}' ;;
  23) echo '{"number":23,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"c-head","url":"https://github.com/acme/tools/pull/23","baseRefName":"jk","statusCheckRollup":'"$check"'}' ;;
  *) exit 1 ;;
esac
`;

interface Task {
  readonly name: string;
  readonly path: string;
  readonly pr: number;
  readonly ref: { workspaceId: string; sessionId: string };
  readonly stateFile: string;
}

async function makeTaskWorktree(repo: string, suffix: string, name: string): Promise<string> {
  const worktree = `${repo}-${suffix}`;
  await run("git", ["worktree", "add", "-b", `task-${suffix}`, worktree], { cwd: repo });
  const dir = join(worktree, ".pi-gui", "bundled-plugins", "lifecycle");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "state.json"),
    JSON.stringify({ stage: "monitor", taskName: name, change: `change-${suffix}` }),
  );
  await writeProjectExtension(worktree, "a-provider.ts", providerSource);
  return worktree;
}

async function makeProject(name: string): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  return repo;
}

async function launchQueue(options: { savedQueue?: string } = {}) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const widgets = await makeProject("merge-queue-widgets");
  const tools = await makeProject("merge-queue-tools");
  const worktrees = {
    A: await makeTaskWorktree(widgets, "a", "Task A"),
    B: await makeTaskWorktree(widgets, "b", "Task B"),
    C: await makeTaskWorktree(tools, "c", "Task C"),
  };
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, "gh"), FAKE_GH);
  await chmod(join(bin, "gh"), 0o755);
  if (options.savedQueue)
    await writeFile(join(userDataDir, "merge-queue.json"), options.savedQueue);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "merge-queue-test",
      defaultModel: "scripted",
      enabledModels: ["merge-queue-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [worktrees.A, worktrees.B, worktrees.C],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` },
  });
  const window = await harness.firstWindow();
  for (const path of Object.values(worktrees)) await waitForWorkspaceByPath(window, path);
  return { harness, window, worktrees };
}

/** Starts a lead in the task's worktree and answers its merge card with "Merge, keep open". */
async function startAndMerge(
  window: Page,
  worktreePath: string,
  name: string,
  pr: number,
): Promise<Task> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.path === worktreePath)!;
  await startThreadFromSurface(window, {
    prompt: `Status of ${name}`,
    workspaceName: workspace.name,
  });
  const card = window.getByRole("region", { name: `PR #${pr} is ready. Merge it?` });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const selected = await getDesktopState(window);
  const task: Task = {
    name,
    path: worktreePath,
    pr,
    ref: { workspaceId: selected.selectedWorkspaceId, sessionId: selected.selectedSessionId },
    stateFile: join(worktreePath, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
  };
  await answerCard(window, "Merge, keep open", undefined, card);
  return task;
}

const tickQueue = (harness: DesktopHarness) =>
  harness.electronApp.evaluate(async () => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: Record<string, () => Promise<void>> })
      .__PI_APP_TEST_HOOKS;
    await hooks?.tickMergeQueue?.();
  });

const threadRow = (window: Page, task: Task) =>
  window.locator(`.session-row[data-session-id="${task.ref.sessionId}"]`);

const lane = (window: Page, label: string) =>
  window.getByTestId("merge-queue").getByRole("group", { name: label, exact: true });

async function openThread(window: Page, task: Task): Promise<void> {
  await threadRow(window, task).locator(".session-row__select").click();
  await expect
    .poll(async () => (await getDesktopState(window)).selectedSessionId)
    .toBe(task.ref.sessionId);
}

/** The text of every message from pi-gui in the open thread, opened one by one. */
async function piGuiMessages(window: Page): Promise<string[]> {
  const rows = window.getByTestId("thread-message-row");
  const bodies: string[] = [];
  for (const row of await rows.all()) {
    const toggle = row.getByTestId("thread-message-toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    bodies.push((await row.getByTestId("thread-message-body").innerText()).trim());
  }
  return bodies;
}

const customMessages = (window: Page, type: string): Locator =>
  window.getByTestId("timeline-custom-message").filter({
    has: window.locator(".timeline-item__custom-type", { hasText: type }),
  });

async function joinAll(harness: DesktopHarness, window: Page, worktrees: Record<string, string>) {
  const a = await startAndMerge(window, worktrees.A!, "Task A", 21);
  const b = await startAndMerge(window, worktrees.B!, "Task B", 22);
  const c = await startAndMerge(window, worktrees.C!, "Task C", 23);
  await expect(window.getByTestId("merge-queue-row")).toHaveCount(3, { timeout: 30_000 });
  // The passes run on a timer; each tick here makes one step per head.
  await expect
    .poll(async () => {
      await tickQueue(harness);
      return window.getByTestId("merge-queue-row").filter({ hasText: "Merging" }).count();
    })
    .toBe(1);
  return { a, b, c };
}

test("the thread and the sidebar show each task's place in the queue", async () => {
  test.setTimeout(240_000);
  const { harness, window, worktrees } = await launchQueue();
  try {
    const { a, b, c } = await joinAll(harness, window, worktrees);
    await chooseThreadGrouping(window, "workspace");

    const section = window.getByRole("region", { name: "Merge queue" });
    await expect(section).toHaveCount(1);
    const firstFolder = window.locator(".workspace-list .workspace-group").first();
    const sectionBox = (await section.boundingBox())!;
    const folderBox = (await firstFolder.boundingBox())!;
    expect(sectionBox.y + sectionBox.height).toBeLessThanOrEqual(folderBox.y + 1);

    const lanes = section.getByTestId("merge-lane");
    await expect(lanes).toHaveCount(2);
    await expect(lanes.nth(0)).toHaveAccessibleName("acme/widgets into jk");
    await expect(lanes.nth(1)).toHaveAccessibleName("acme/tools into jk");
    const widgets = lane(window, "acme/widgets into jk");
    await expect(widgets.getByTestId("merge-queue-row")).toHaveCount(2);
    await expect(widgets.getByTestId("merge-queue-row").nth(0)).toContainText("Task A");
    await expect(widgets.getByTestId("merge-queue-row").nth(1)).toContainText("Task B");
    await expect(lane(window, "acme/tools into jk").getByTestId("merge-queue-row")).toHaveCount(1);
    await expect(widgets.getByTestId("merge-lane-activity")).toHaveAttribute(
      "data-activity",
      "active",
    );
    await expect(widgets.getByTestId("merge-queue-row").nth(0)).toContainText(
      "Updating the branch",
    );
    await expect(widgets.getByTestId("merge-queue-row").nth(1)).toContainText(
      "Waiting for its turn",
    );
    await expect(lane(window, "acme/tools into jk").getByTestId("merge-queue-row")).toContainText(
      "Merging",
    );

    await expect(threadRow(window, a).getByTestId("merge-status")).toHaveText(
      "Approved for merge - updating with base",
    );
    await expect(threadRow(window, b).getByTestId("merge-status")).toHaveText(
      "Approved for merge - 2 of 2 in queue",
    );
    await expect(threadRow(window, c).getByTestId("merge-status")).toHaveText(
      "Approved for merge - merging",
    );

    await openThread(window, a);
    const aStatus = window.getByTestId("merge-queue-status");
    await expect(aStatus).toContainText("acme/widgets into jk");
    await expect(aStatus).toContainText("Approved for merge - updating with base");
    await expect(aStatus).toContainText("Head");
    await expect(aStatus).toContainText(/\d+ min/);
    await expect(aStatus.getByRole("button", { name: "Leave queue" })).toBeVisible();
    const aMessages = (await piGuiMessages(window)).filter((text) =>
      text.includes("at the head of the merge queue"),
    );
    expect(aMessages).toHaveLength(1);

    await openThread(window, b);
    const bStatus = window.getByTestId("merge-queue-status");
    await expect(bStatus).toContainText("Approved for merge - 2 of 2 in queue");
    await expect(bStatus).not.toContainText("Head");
    expect(await piGuiMessages(window)).toEqual([]);

    await openThread(window, c);
    const cMessages = (await piGuiMessages(window)).filter((text) =>
      text.includes("--match-head-commit"),
    );
    expect(cMessages).toHaveLength(1);

    await widgets.getByTestId("merge-queue-row").nth(1).click();
    await expect
      .poll(async () => (await getDesktopState(window)).selectedSessionId)
      .toBe(b.ref.sessionId);

    await chooseThreadGrouping(window, "time");
    await expect(window.getByRole("region", { name: "Merge queue" })).toHaveCount(1);
    await expect(threadRow(window, a).getByTestId("merge-status")).toHaveText(
      "Approved for merge - updating with base",
    );
    await expect(threadRow(window, c).getByTestId("merge-status")).toHaveText(
      "Approved for merge - merging",
    );
  } finally {
    await harness.close();
  }
});

test("leave queue and resume work from the thread and the sidebar", async () => {
  test.setTimeout(240_000);
  const saved = JSON.stringify({
    version: 1,
    entries: [],
    lanes: [
      {
        repository: "acme/old",
        base: "jk",
        ejectsInRow: 3,
        pausedAt: "2026-12-26T09:00:00.000Z",
      },
    ],
  });
  const { harness, window, worktrees } = await launchQueue({ savedQueue: saved });
  try {
    const { b, c } = await joinAll(harness, window, worktrees);

    const old = lane(window, "acme/old into jk");
    await expect(old.getByTestId("merge-lane-activity")).toHaveAttribute("data-activity", "paused");
    await expect(old).toContainText("Paused after 3 ejects in a row");
    await expect(old.getByRole("button", { name: "Resume" })).toBeVisible();

    await openThread(window, b);
    await window
      .getByTestId("merge-queue-status")
      .getByRole("button", { name: "Leave queue" })
      .click();
    await expect(window.getByTestId("merge-queue-status")).toHaveCount(0);
    await expect(threadRow(window, b).getByTestId("merge-status")).toHaveCount(0);
    await expect(lane(window, "acme/widgets into jk").getByTestId("merge-queue-row")).toHaveCount(
      1,
    );
    const taskState = async (task: Task) =>
      JSON.parse(await readFile(task.stateFile, "utf8")) as Record<string, unknown>;
    await expect.poll(async () => (await taskState(b)).mergeApproval).toBeUndefined();
    const left = customMessages(window, "merge-queue-left");
    await expect(left).toHaveCount(1);
    await expect(left).toContainText("removed");

    await window
      .getByTestId("merge-queue")
      .getByRole("button", { name: /^Leave queue .*Task C/ })
      .click();
    await expect(lane(window, "acme/tools into jk")).toHaveCount(0);

    await old.getByRole("button", { name: "Resume" }).click();
    await expect(lane(window, "acme/old into jk")).toHaveCount(0);

    const widgets = lane(window, "acme/widgets into jk");
    await expect(widgets).toHaveCount(1);
    await expect(widgets.getByTestId("merge-queue-row")).toHaveCount(1);
    await expect(widgets.getByTestId("merge-queue-row")).toContainText("Task A");
    await expect.poll(async () => (await taskState(c)).mergeApproval).toBeUndefined();
  } finally {
    await harness.close();
  }
});
