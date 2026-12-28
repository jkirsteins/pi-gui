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
import {
  fakeGh,
  makeProject,
  makeTaskWorktree,
  startAndMerge,
  tickQueue,
  type Task,
} from "../helpers/merge-queue-rig";

const run = promisify(execFile);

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
  const flagFile = join(userDataDir, "d-flag");
  await writeFile(join(bin, "gh"), fakeGh(flagFile));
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
  return { harness, window, worktrees, flagFile };
}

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

const queueToggle = (window: Page) => window.getByTestId("merge-queue-toggle");
const queueSummary = (window: Page) => window.getByTestId("merge-queue-summary");

/** The row's accessible name holds the summary as words, and the row shows exactly these chips, in order, and no words. */
async function expectSummary(
  window: Page,
  text: string,
  chips: readonly (readonly [kind: string, count: string])[],
): Promise<void> {
  await expect(queueToggle(window)).toHaveAttribute("aria-label", `Merge queue, ${text}`);
  const shown = queueSummary(window).locator('[data-testid^="merge-queue-chip-"]');
  await expect(shown).toHaveText(chips.map(([, count]) => count));
  expect(
    await shown.evaluateAll((all) => all.map((chip) => chip.getAttribute("data-testid"))),
  ).toEqual(chips.map(([kind]) => `merge-queue-chip-${kind}`));
  for (const chip of await shown.all()) await expect(chip.locator("svg")).toHaveCount(1);
}

/** Opens the Merge queue row's details when they are closed. */
async function openQueue(window: Page): Promise<void> {
  if ((await queueToggle(window).getAttribute("aria-expanded")) !== "true")
    await queueToggle(window).click();
  await expect(queueToggle(window)).toHaveAttribute("aria-expanded", "true");
}

async function joinAll(harness: DesktopHarness, window: Page, worktrees: Record<string, string>) {
  await openQueue(window);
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
    // An empty queue still shows its row, collapsed.
    await expect(queueSummary(window)).toHaveText("Empty");
    await expectSummary(window, "Empty", []);
    await expect(queueSummary(window)).toHaveAttribute("data-attention", "false");
    await expect(queueToggle(window)).toHaveAttribute("aria-expanded", "false");
    await expect(window.getByTestId("merge-lane")).toHaveCount(0);

    const { a, b, c } = await joinAll(harness, window, worktrees);
    await chooseThreadGrouping(window, "workspace");
    const chips = [
      ["merging", "2"],
      ["waiting", "1"],
    ] as const;
    await expectSummary(window, "2 merging, 1 waiting", chips);
    await expect(queueSummary(window)).toHaveText("21");
    const color = (kind: string) =>
      window
        .getByTestId(`merge-queue-chip-${kind}`)
        .evaluate((chip) => getComputedStyle(chip).color);
    expect(await color("merging")).not.toBe(await color("waiting"));
    for (const row of await window.getByTestId("merge-queue-row").all())
      await expect(row).not.toContainText("[");

    // Collapsed, the row keeps its summary and shows no lane.
    await queueToggle(window).click();
    await expect(queueToggle(window)).toHaveAttribute("aria-expanded", "false");
    await expect(window.getByTestId("merge-lane")).toHaveCount(0);
    await expectSummary(window, "2 merging, 1 waiting", chips);
    await openQueue(window);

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

    // A queued thread's row shows the pill "Queued" with the queue mark; the full line is its label.
    const mark = (task: Task) => threadRow(window, task).getByTestId("merge-status");
    await expect(mark(a)).toHaveText("Head");
    await expect(mark(a)).toHaveAttribute("aria-label", "Approved for merge - updating with base");
    await expect(mark(a).locator("svg")).toHaveCount(1);
    await expect(mark(b)).toHaveText("2");
    await expect(mark(b)).toHaveAttribute("aria-label", "Approved for merge - 2 of 2 in queue");
    await expect(mark(c)).toHaveText("Head");
    await expect(mark(c)).toHaveAttribute("aria-label", "Approved for merge - merging");
    for (const task of [a, b, c]) {
      await expect(threadRow(window, task).locator(".session-row__stage")).toContainText("Queued");
      await expect(threadRow(window, task)).not.toContainText("Approved for merge");
    }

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
    await expect(mark(a)).toHaveAttribute("aria-label", "Approved for merge - updating with base");
    await expect(mark(c)).toHaveAttribute("aria-label", "Approved for merge - merging");
  } finally {
    await harness.close();
  }
});

test("a task that waits to retry a check says so in the sidebar and the thread", async () => {
  test.setTimeout(240_000);
  const { harness, window, worktrees, flagFile } = await launchQueue();
  try {
    await openQueue(window);
    // The check fails after the pull request was ready enough for the merge card.
    const a = await startAndMerge(window, worktrees.A, "Task A", 21, () =>
      writeFile(`${flagFile}.vercel`, ""),
    );
    const row = window.getByTestId("merge-queue-row");
    await expect
      .poll(async () => {
        await tickQueue(harness);
        return row.innerText();
      })
      .toContain("Fixing CI");
    await openThread(window, a);
    const messages = (await piGuiMessages(window)).filter((text) =>
      text.includes("left the line of the merge queue"),
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("Vercel");

    const head = "a-head";
    await writeFile(
      join(worktrees.A, ".pi-gui", "bundled-plugins", "lifecycle", "check-retries.json"),
      JSON.stringify({
        Vercel: { head, retryAt: "2026-12-29T15:29:48Z", tries: 0, reason: "rate limit" },
      }),
    );
    await expect
      .poll(async () => {
        await tickQueue(harness);
        return row.innerText();
      })
      .toContain("Waiting to retry Vercel");
    const status = window.getByTestId("merge-queue-status");
    await expect(status).toContainText("Approved for merge - waiting to retry Vercel");
    await expect(status).not.toContainText("fixing CI");
    if (process.env.PI_APP_TEST_SCREENSHOT)
      await window.screenshot({ path: process.env.PI_APP_TEST_SCREENSHOT });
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
    merged: [
      {
        id: "gone",
        workspaceId: "/gone/worktree",
        sessionId: "gone-session",
        title: "Shared client core",
        backlogTask: "TASK-473.17",
        repository: "acme/old",
        base: "jk",
        pr: 270,
        url: "https://github.com/acme/old/pull/270",
        joinedAt: "2026-12-26T08:00:00.000Z",
        mergedAt: "2026-12-26T08:00:23.000Z",
      },
    ],
  });
  const { harness, window, worktrees } = await launchQueue({ savedQueue: saved });
  try {
    // A paused lane shows on the collapsed row.
    await expect(queueToggle(window)).toHaveAttribute("aria-expanded", "false");
    await expectSummary(window, "Lane paused", [["paused", "1"]]);
    await expect(queueSummary(window)).toHaveAttribute("data-attention", "true");
    await expect(window.getByTestId("merge-lane")).toHaveCount(0);

    // The details list the last merges; a row whose thread is gone opens nothing.
    await openQueue(window);
    const mergedRows = window
      .getByTestId("merge-queue-merged")
      .getByTestId("merge-queue-merged-row");
    await expect(mergedRows).toHaveCount(1);
    for (const text of ["Shared client core", "TASK-473.17", "#270", "23 s in queue"])
      await expect(mergedRows).toContainText(text);
    const before = (await getDesktopState(window)).selectedSessionId;
    await mergedRows.click();
    expect((await getDesktopState(window)).selectedSessionId).toBe(before);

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
