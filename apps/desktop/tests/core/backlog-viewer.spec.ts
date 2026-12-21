import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  addFixtureTask,
  createBacklogFixture,
  holdBacklogReads,
  launchBacklogFixture,
  makeRealBacklog,
  readFakeBacklogCalls,
  writeBacklogFixture,
  type BacklogFixture,
} from "../helpers/backlog-fixtures";
import {
  assertExists,
  createPermanentWorktreeFromSidebar,
  createSessionViaIpc,
  getDesktopState,
  readMainIpcCalls,
  replaceToolLaunchers,
  seedNamedTextSessionFixture,
  slowMainIpc,
  makeGitWorkspace,
  waitForMainIpcReplies,
  waitForRendererToApplyReplies,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";

const FIXTURES = join(__dirname, "..", "fixtures", "backlog-viewer");
const BUILD = "[Build] TASK-2: Sidebar polish";
const IMPLEMENTER = "Implementer: TASK-2: Sidebar polish";
const GONE = "[Build] TASK-404: Gone";
const PLAIN = "Plain sibling thread";

const taskRow = (window: Page, id: string): Locator =>
  window.locator(`.backlog-row[data-task-id="${id}"]`);
const taskCard = (window: Page, id: string): Locator =>
  window.locator(`.backlog-card[data-task-id="${id}"]`);
const detail = (window: Page): Locator => window.getByTestId("backlog-detail");
const picker = (window: Page): Locator => window.getByTestId("backlog-repo-picker");
const sortButton = (window: Page): Locator => window.getByTestId("backlog-sort");
const stagedThread = (window: Page, title: string): Locator =>
  window.locator(".session-row").filter({
    has: window.locator(`.session-row__title[title="${title}"]`),
  });

async function openBacklog(window: Page): Promise<void> {
  await window.getByTestId("sidebar-backlog").click();
  await expect(window.getByTestId("backlog-view")).toBeVisible();
  await expect(window.getByRole("heading", { name: "Backlog", exact: true })).toBeVisible();
}

async function showRepository(window: Page, name: string): Promise<void> {
  if (((await picker(window).innerText()) ?? "").trim() !== name) {
    await picker(window).click();
    await window.getByRole("menuitemradio", { name: new RegExp(`^${name}`) }).click();
  }
  await expect(picker(window)).toHaveText(name);
}

async function openBacklogOn(window: Page, name: string): Promise<void> {
  await openBacklog(window);
  await showRepository(window, name);
  await expect(window.getByTestId("backlog-list")).toBeVisible();
}

async function chooseSort(window: Page, label: string): Promise<void> {
  await sortButton(window).click();
  await window
    .getByRole("group", { name: "Sort by" })
    .getByRole("menuitemradio", { name: label, exact: true })
    .click();
}

async function setShowDone(window: Page): Promise<void> {
  await sortButton(window).click();
  await window.getByRole("menuitemcheckbox", { name: "Show done tasks" }).click();
}

async function rowIds(window: Page, group: string): Promise<(string | null)[]> {
  return window
    .locator(`.backlog-group[data-group="${group}"] .backlog-row`)
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-task-id")));
}

async function withApp(
  options: Parameters<typeof createBacklogFixture>[0],
  run: (context: {
    fixture: BacklogFixture;
    harness: DesktopHarness;
    window: Page;
  }) => Promise<void>,
  launch: Parameters<typeof launchBacklogFixture>[1] = {},
): Promise<void> {
  const fixture = await createBacklogFixture(options);
  const { harness, window } = await launchBacklogFixture(fixture, launch);
  try {
    await run({ fixture, harness, window });
  } finally {
    await harness.close();
  }
}

type EpicAppRun = (context: {
  fixture: BacklogFixture;
  harness: DesktopHarness;
  window: Page;
}) => Promise<void>;
type EpicAppExtra = (fixture: BacklogFixture) => Promise<void>;

/**
 * Alpha plus TASK-1.1 (bug, To Do) and TASK-1.2 (Done) as subtasks of TASK-1. An optional
 * `extra` step runs after they are added and before launch.
 */
async function withEpicApp(run: EpicAppRun): Promise<void>;
async function withEpicApp(extra: EpicAppExtra, run: EpicAppRun): Promise<void>;
async function withEpicApp(first: EpicAppRun | EpicAppExtra, second?: EpicAppRun): Promise<void> {
  const extra = second ? (first as EpicAppExtra) : undefined;
  const run = second ?? (first as EpicAppRun);
  const fixture = await createBacklogFixture();
  await addFixtureTask(fixture.alpha, "TASK-1.1", "Draft the welcome screen", {
    parentTaskId: "TASK-1",
    type: "bug",
  });
  await addFixtureTask(fixture.alpha, "TASK-1.2", "Pick the tone", {
    parentTaskId: "TASK-1",
    status: "Done",
  });
  await extra?.(fixture);
  const { harness, window } = await launchBacklogFixture(fixture);
  try {
    await run({ fixture, harness, window });
  } finally {
    await harness.close();
  }
}

const filterMenu = (window: Page): Locator => window.getByRole("menu", { name: "Filter" });
const filterChips = (window: Page): Locator => window.getByTestId("backlog-filter-chips");

async function toggleFilter(window: Page, group: string, choice: string): Promise<void> {
  if (!(await filterMenu(window).isVisible())) {
    await window.getByTestId("backlog-filter").click();
  }
  await filterMenu(window)
    .getByRole("group", { name: group })
    .getByRole("menuitemcheckbox", { name: choice, exact: true })
    .click();
}

async function closeFilterMenu(window: Page): Promise<void> {
  await window.keyboard.press("Escape");
  await expect(filterMenu(window)).toHaveCount(0);
}

const detailProperty = (window: Page, label: string): Locator =>
  detail(window).locator(
    `xpath=.//dt[normalize-space(text())="${label}"]/following-sibling::dd[1]`,
  );

async function waitForBacklogDiscovery(window: Page): Promise<void> {
  await expect(window.locator(".sidebar__nav")).toHaveAttribute("data-backlog-state", "ready");
}

test("backlog nav item is shown when a repository has a backlog", async () => {
  const fixture = await createBacklogFixture();
  // The scenario's setup: one registered git repository, and it has backlog/config.yml.
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.alpha],
  });
  try {
    await waitForBacklogDiscovery(window);
    const items = window.locator(".sidebar__nav .sidebar__nav-item");
    const labels = (await items.allInnerTexts()).map((label) => label.trim());
    const scheduled = labels.indexOf("Scheduled");
    expect(scheduled).toBeGreaterThanOrEqual(0);
    expect(labels[scheduled + 1]).toBe("Backlog");
    await window.getByRole("button", { name: "Backlog", exact: true }).click();
    await expect(window.getByRole("heading", { name: "Backlog", exact: true })).toBeVisible();
    await expect(window.getByTestId("backlog-view")).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("backlog nav item is hidden without any backlog", async () => {
  const fixture = await createBacklogFixture();
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.gamma],
  });
  try {
    // Discovery is asynchronous; only its answer for this workspace makes the absence meaningful.
    await waitForBacklogDiscovery(window);
    await expect(window.getByRole("button", { name: "Scheduled", exact: true })).toBeVisible();
    await expect(window.getByTestId("sidebar-backlog")).toHaveCount(0);
    await expect(window.getByRole("button", { name: "Backlog", exact: true })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("repo picker lists repositories with and without a backlog", async () => {
  await withApp({ alphaThreads: [PLAIN] }, async ({ fixture, window }) => {
    await createWorktreeOf(window, fixture.alpha);
    await openBacklog(window);
    await picker(window).click();
    const menu = window.getByRole("menu", { name: "Repository" });
    const items = menu.getByRole("menuitemradio");
    await expect(items).toHaveCount(3);
    const alpha = items.filter({ hasText: "alpha" });
    const beta = items.filter({ hasText: "beta" });
    const gamma = items.filter({ hasText: "gamma" });
    await expect(alpha).toBeEnabled();
    await expect(alpha).toContainText("7 tasks");
    await expect(alpha).toContainText("2 in progress");
    await expect(beta).toBeEnabled();
    await expect(beta).toContainText("3 tasks");
    await expect(beta).toContainText("1 in progress");
    await expect(gamma).toBeDisabled();
  });
});

test("a backlog created after the view loaded can be chosen", async () => {
  const title = "[Build] TASK-1: Beta first task";
  const fixture = await createBacklogFixture({});
  await seedNamedTextSessionFixture(fixture.agentDir, fixture.gamma, {
    title,
    userText: `Synthetic ${title}`,
    assistantText: "Reply",
  });
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.alpha, fixture.gamma],
  });
  try {
    await waitForBacklogDiscovery(window);
    const open = stagedThread(window, title).getByRole("button", {
      name: "Open TASK-1 in Backlog",
    });
    await expect(open).toHaveCount(0);
    await openBacklogOn(window, "alpha");
    await writeBacklogFixture(fixture.gamma, "beta");
    await picker(window).click();
    const gamma = window
      .getByRole("menu", { name: "Repository" })
      .getByRole("menuitemradio", { name: /^gamma/ });
    await expect(gamma).toBeEnabled();
    await expect(gamma).toContainText("3 tasks");
    await gamma.click();
    await expect(picker(window)).toHaveText("gamma");
    await expect(taskRow(window, "TASK-1")).toContainText("Beta first task");
    await expect(open).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("an older repository list answer does not undo a newer one", async () => {
  const fixture = await createBacklogFixture({});
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.alpha, fixture.gamma],
  });
  const heldIn = async (repository: string): Promise<boolean> =>
    (await readFakeBacklogCalls(fixture)).some(
      (call) => call.cwd === repository && (call as { held?: boolean }).held,
    );
  try {
    await openBacklogOn(window, "alpha");
    await slowMainIpc(harness, { channels: [desktopIpc.listBacklogRepositories] });
    await holdBacklogReads(fixture, [fixture.alpha, fixture.gamma]);
    await picker(window).click();
    const menu = window.getByRole("menu", { name: "Repository" });
    const gamma = menu.getByRole("menuitemradio", { name: /^gamma/ });
    await expect(gamma).toBeDisabled();
    // Main checked every repository for a backlog before it started alpha's count read.
    await expect.poll(() => heldIn(fixture.alpha)).toBe(true);
    await picker(window).click();
    await expect(menu).toHaveCount(0);
    await writeBacklogFixture(fixture.gamma, "beta");
    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      for (const win of BrowserWindow.getAllWindows()) win.emit("focus");
    });
    await waitForMainIpcReplies(harness, desktopIpc.listBacklogRepositories, 1);
    await picker(window).click();
    await expect(gamma).toBeEnabled();
    await gamma.click();
    await expect(picker(window)).toHaveText("gamma");
    await expect.poll(() => heldIn(fixture.gamma)).toBe(true);
    await holdBacklogReads(fixture, [fixture.gamma]);
    // Reply 1 answered the focus refresh; reply 2 is the first picker open's older list.
    await waitForMainIpcReplies(harness, desktopIpc.listBacklogRepositories, 2);
    expect(await readMainIpcCalls(harness, desktopIpc.listBacklogRepositories)).toBe(3);
    await waitForRendererToApplyReplies(window);
    await expect(picker(window)).toHaveText("gamma");
    await holdBacklogReads(fixture, []);
    await expect(taskRow(window, "TASK-1")).toContainText("Beta first task");
    await expect(picker(window)).toHaveText("gamma");
  } finally {
    await harness.close();
  }
});

test("choosing another repository shows its tasks", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await expect(taskRow(window, "TASK-2")).toContainText("Sidebar polish");
    await showRepository(window, "beta");
    await expect(taskRow(window, "TASK-1")).toContainText("Beta first task");
    await expect(taskRow(window, "TASK-2")).toContainText("Beta second task");
    await expect(taskRow(window, "TASK-3")).toContainText("Beta third task");
    await expect(window.locator(".backlog-row")).toHaveCount(3);
    await expect(picker(window)).toHaveText("beta");
  });
});

test("backlog opens on the selected thread repository", async () => {
  await withApp({ betaThreads: ["Beta thread"] }, async ({ window }) => {
    await window
      .locator(".session-row", { hasText: "Beta thread" })
      .locator(".session-row__select")
      .click();
    await expect(window.locator(".chat-header__title")).toHaveText("Beta thread");
    await openBacklog(window);
    await expect(picker(window)).toHaveText("beta");
  });
});

async function createWorktreeOf(window: Page, repoPath: string) {
  const root = await waitForWorkspaceByPath(window, repoPath);
  return createPermanentWorktreeFromSidebar(window, root);
}

test("a worktree shows the repository backlog", async () => {
  test.setTimeout(90_000);
  await withApp({}, async ({ fixture, window }) => {
    const linked = await createWorktreeOf(window, fixture.alpha);
    await writeBacklogFixture(linked.path, "alpha-worktree");
    await createSessionViaIpc(window, linked.id, "Worktree thread");
    await window
      .locator(".session-row", { hasText: "Worktree thread" })
      .locator(".session-row__select")
      .click();
    await expect(window.locator(".chat-header__title")).toHaveText("Worktree thread");
    await openBacklog(window);
    await expect(picker(window)).toHaveText("alpha");
    await expect(taskRow(window, "TASK-2")).toContainText("Sidebar polish");
    await expect(window.getByText("Stale worktree task")).toHaveCount(0);
    const calls = await readFakeBacklogCalls(fixture);
    expect(calls.length).toBeGreaterThan(0);
    expect(new Set(calls.map((call) => call.cwd))).toEqual(new Set([fixture.alpha]));
  });
});

test("missing backlog cli shows an install hint", async () => {
  await withApp(
    { alphaThreads: [PLAIN] },
    async ({ window }) => {
      await openBacklog(window);
      await expect(window.getByText("Backlog.md CLI not found")).toBeVisible();
      await expect(window.getByText("npm i -g backlog.md")).toBeVisible();
      // The sidebar has no "Threads" item any more (jk removed it); a thread row is how the user
      // goes back to the threads view, as it is from Scheduled.
      await window
        .locator(".session-row", { hasText: PLAIN })
        .locator(".session-row__select")
        .click();
      await expect(window.getByTestId("backlog-view")).toHaveCount(0);
      await expect(window.locator(".chat-header__title")).toHaveText(PLAIN);
    },
    { withoutCli: true },
  );
});

test("a failing backlog cli shows its error", async () => {
  await withApp(
    {},
    async ({ window }) => {
      await openBacklog(window);
      await expect(window.getByTestId("backlog-problem")).toContainText("Backlog config is broken");
    },
    { failWith: "Backlog config is broken" },
  );
});

test("the list refreshes when backlog files change", async () => {
  await withApp({}, async ({ fixture, window }) => {
    await openBacklogOn(window, "alpha");
    await expect(taskRow(window, "TASK-2")).toBeVisible();
    await expect(taskRow(window, "TASK-99")).toHaveCount(0);
    await addFixtureTask(fixture.alpha, "TASK-99", "Added while open");
    await expect(taskRow(window, "TASK-99")).toContainText("Added while open", { timeout: 5_000 });
  });
});

test("list shows status groups with counts", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    const headers = window.locator(".backlog-group__header");
    await expect(headers).toHaveCount(2);
    await expect(headers.nth(0).locator(".backlog-group__name")).toHaveText("To Do");
    await expect(headers.nth(0).locator(".backlog-group__count")).toHaveText("3");
    await expect(headers.nth(1).locator(".backlog-group__name")).toHaveText("In Progress");
    await expect(headers.nth(1).locator(".backlog-group__count")).toHaveText("2");
    expect(await rowIds(window, "To Do")).toEqual(["TASK-1", "TASK-2", "TASK-5"]);
    expect(await rowIds(window, "In Progress")).toEqual(["TASK-3", "TASK-4"]);
  });
});

test("a list row shows the task metadata", async () => {
  await withApp({ alphaThreads: [BUILD] }, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    const row = taskRow(window, "TASK-2");
    await expect(row.locator(".backlog-row__id")).toHaveText("TASK-2");
    await expect(row.locator(".backlog-row__title")).toHaveText("Sidebar polish");
    await expect(row.locator(".backlog-label")).toHaveText(["ui", "sidebar"]);
    await expect(row.locator(".backlog-row__more")).toHaveText("+1");
    await expect(row.locator(".backlog-row__criteria")).toHaveText("1/3");
    await expect(row.locator(".backlog-row__blocked")).toHaveText("Blocked");
    await expect(row.getByLabel("Stage: Build")).toHaveText("Build");
    await expect(row.getByRole("img", { name: "Priority: high" })).toBeVisible();
    await expect(row.getByRole("img", { name: "Status: To Do" })).toBeVisible();
    await expect(row.locator(".backlog-row__time")).toHaveText(/^(now|\d+(m|h|d|w|mo|y))$/);
    await expect(taskRow(window, "TASK-1").locator(".backlog-row__blocked")).toHaveCount(0);
  });
});

test("done tasks are hidden until show done is switched on", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await expect(window.locator('.backlog-group[data-group="Done"]')).toHaveCount(0);
    await expect(taskRow(window, "TASK-6")).toHaveCount(0);
    await expect(taskRow(window, "TASK-7")).toHaveCount(0);
    await setShowDone(window);
    const group = window.locator('.backlog-group[data-group="Done"]');
    await expect(group.locator(".backlog-group__count")).toHaveText("2");
    await expect(group.locator(".backlog-row")).toHaveCount(2);
    await expect(taskRow(window, "TASK-6")).toBeVisible();
  });
});

test("choosing sort by priority reorders the list", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    expect(await rowIds(window, "To Do")).toEqual(["TASK-1", "TASK-2", "TASK-5"]);
    await chooseSort(window, "Priority");
    await expect(sortButton(window)).toHaveText("Priority");
    await expect.poll(() => rowIds(window, "To Do")).toEqual(["TASK-2", "TASK-1", "TASK-5"]);
  });
});

test("search with no matches shows an empty message", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await window.getByLabel("Search tasks").fill("zzz-no-such-task");
    await expect(window.locator(".backlog-row")).toHaveCount(0);
    await expect(window.getByText("No tasks match")).toBeVisible();
    await window.getByLabel("Search tasks").fill("sidebar");
    await expect(window.locator(".backlog-row")).toHaveCount(1);
  });
});

test("board shows one column per status", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await window.getByRole("button", { name: "Board layout" }).click();
    const columns = window.locator(".backlog-column");
    await expect(columns).toHaveCount(2);
    await expect(columns.nth(0)).toHaveAttribute("data-column", "To Do");
    await expect(columns.nth(0).locator(".backlog-card")).toHaveCount(3);
    await expect(columns.nth(1)).toHaveAttribute("data-column", "In Progress");
    await expect(columns.nth(1).locator(".backlog-card")).toHaveCount(2);
    await expect(window.locator('.backlog-column[data-column="Done"]')).toHaveCount(0);
    // Columns come from the configured statuses, not from the tasks that match the search.
    await window.getByLabel("Search tasks").fill("zzz-no-such-task");
    await expect(window.locator(".backlog-card")).toHaveCount(0);
    await expect(columns).toHaveCount(2);
    await expect(columns.nth(0)).toHaveAttribute("data-column", "To Do");
    await expect(columns.nth(1)).toHaveAttribute("data-column", "In Progress");
    await expect(window.getByTestId("backlog-no-tasks")).toHaveText("No tasks match");
    await window.getByLabel("Search tasks").fill("");
    await sortButton(window).click();
    for (const name of ["Status", "Priority", "Milestone", "No grouping"]) {
      await expect(
        window
          .getByRole("group", { name: "Group by" })
          .getByRole("menuitemradio", { name, exact: true }),
      ).toBeDisabled();
    }
  });
});

test("board card opens the detail panel", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await window.getByRole("button", { name: "Board layout" }).click();
    await taskCard(window, "TASK-2").click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
    await expect(detail(window).getByRole("heading", { level: 2 })).toHaveText("Sidebar polish");
    await expect(window.getByTestId("backlog-board")).toBeVisible();
    await expect(taskCard(window, "TASK-2")).toHaveAttribute("aria-selected", "true");
  });
});

test("layout and sort choices survive a restart", async () => {
  const fixture = await createBacklogFixture();
  const first = await launchBacklogFixture(fixture);
  try {
    await openBacklogOn(first.window, "alpha");
    await first.window.getByRole("button", { name: "Board layout" }).click();
    await chooseSort(first.window, "Priority");
    await setShowDone(first.window);
    await expect(first.window.locator('.backlog-column[data-column="Done"]')).toHaveCount(1);
  } finally {
    await first.harness.close();
  }
  const second = await launchBacklogFixture(fixture);
  try {
    await openBacklog(second.window);
    await expect(second.window.getByTestId("backlog-board")).toBeVisible();
    await expect(sortButton(second.window)).toHaveText("Priority");
    await expect(second.window.locator('.backlog-column[data-column="Done"]')).toHaveCount(1);
  } finally {
    await second.harness.close();
  }
});

test("detail panel shows all task fields and comments", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-3").click();
    const panel = detail(window);
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-3");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Ship the release notes");
    const properties = panel.locator(".backlog-detail__properties");
    await expect(properties).toContainText("In Progress");
    await expect(properties).toContainText("High");
    await expect(properties).toContainText("Feature");
    await expect(properties).toContainText("m-0");
    await expect(properties).toContainText("docs");
    await expect(properties).toContainText("release");
    const fixtureTask = (
      JSON.parse(await readFile(join(FIXTURES, "alpha", "task-task-3.json"), "utf8")) as {
        task: { createdAt: string; updatedAt: string; comments: { createdAt: string }[] };
      }
    ).task;
    const shown = (iso: string) =>
      window.evaluate(
        (value) =>
          new Date(Date.parse(value)).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        iso,
      );
    const property = (label: string) => properties.locator(`dt:text-is("${label}") + dd`);
    // TASK-3 was edited over a minute after it was created, so the two values read differently.
    expect(await shown(fixtureTask.updatedAt)).not.toBe(await shown(fixtureTask.createdAt));
    await expect(property("Created").locator("time")).toHaveAttribute(
      "datetime",
      fixtureTask.createdAt,
    );
    await expect(property("Created")).toHaveText(await shown(fixtureTask.createdAt));
    await expect(property("Updated").locator("time")).toHaveAttribute(
      "datetime",
      fixtureTask.updatedAt,
    );
    await expect(property("Updated")).toHaveText(await shown(fixtureTask.updatedAt));
    await expect(property("Depends on")).toHaveText("TASK-1");
    await expect(property("Depends on").getByRole("button", { name: "TASK-1" })).toBeVisible();
    await expect(panel.getByText("release notes", { exact: false }).first()).toBeVisible();
    await expect(panel.locator("strong")).toHaveText("release notes");
    await expect(panel.getByRole("checkbox", { name: "Notes list every change" })).toBeChecked();
    await expect(panel.getByRole("checkbox", { name: "Notes are reviewed" })).not.toBeChecked();
    await expect(panel.getByRole("heading", { name: /^Implementation plan/ })).toBeVisible();
    await expect(panel.getByText("Collect the changes")).toBeVisible();
    await expect(panel.getByText("Write the notes")).toBeVisible();
    await expect(panel.getByText("Started from the changelog.")).toBeVisible();
    await expect(panel.getByText("Notes drafted and linked.")).toBeVisible();
    await expect(panel.getByText("https://example.com/release-notes")).toBeVisible();
    await expect(panel.getByText("docs/releasing.md")).toBeVisible();
    const comments = panel.locator(".backlog-comment");
    await expect(comments).toHaveCount(2);
    await expect(comments.nth(0)).toContainText("First comment: drafted the outline.");
    await expect(comments.nth(0)).toContainText("ann");
    await expect(comments.nth(1)).toContainText("Second comment: waiting for review.");
    const [firstAt, secondAt] = fixtureTask.comments.map((comment) => comment.createdAt);
    expect(firstAt).not.toBe(secondAt);
    await expect(comments.nth(0).locator("time")).toHaveAttribute("datetime", firstAt!);
    await expect(comments.nth(0).locator("time")).toHaveText(await shown(firstAt!));
    await expect(comments.nth(1).locator("time")).toHaveAttribute("datetime", secondAt!);
    await expect(comments.nth(1).locator("time")).toHaveText(await shown(secondAt!));
  });
});

test("empty detail sections are not shown", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-1").click();
    const panel = detail(window);
    await expect(panel.getByText("Draft the first-run copy.")).toBeVisible();
    for (const name of [
      "Comments",
      "Implementation notes",
      "Implementation plan",
      "Final summary",
      "References",
    ]) {
      await expect(panel.getByRole("heading", { name: new RegExp(`^${name}`) })).toHaveCount(0);
    }
  });
});

test("html in task text is not rendered", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-4").click();
    const panel = detail(window);
    await expect(panel.getByText("after", { exact: false })).toBeVisible();
    await expect(panel.locator("img")).toHaveCount(0);
    expect(
      await window.evaluate(() => (globalThis as { __backlogXss?: unknown }).__backlogXss),
    ).toBeUndefined();
  });
});

test("markdown images in task text are not loaded", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-5").click();
    const panel = detail(window);
    // TASK-5's description is "Low priority cleanup. ![tracking pixel](https://example.com/pixel.png)".
    await expect(panel.getByText("Low priority cleanup.")).toBeVisible();
    await expect(panel.getByText("[tracking pixel]")).toBeVisible();
    await expect(panel.locator("img")).toHaveCount(0);
    expect(
      await window.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .some((entry) => entry.name.startsWith("https://example.com/")),
      ),
    ).toBe(false);
  });
});

test("clicking a dependency opens that task", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-2").click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
    await detail(window).getByRole("button", { name: "TASK-1", exact: true }).click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-1");
    await expect(taskRow(window, "TASK-1")).toHaveAttribute("aria-selected", "true");

    // TASK-2 also depends on TASK-6, which is Done and so hidden: opening it must show its row.
    await taskRow(window, "TASK-2").click();
    await expect(taskRow(window, "TASK-6")).toHaveCount(0);
    await detail(window).getByRole("button", { name: "TASK-6", exact: true }).click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-6");
    await expect(taskRow(window, "TASK-6")).toBeVisible();
    await expect(taskRow(window, "TASK-6")).toHaveAttribute("aria-selected", "true");

    // A dependency hidden by the search is shown too.
    await taskRow(window, "TASK-2").click();
    await window.getByLabel("Search tasks").fill("sidebar");
    await expect(taskRow(window, "TASK-1")).toHaveCount(0);
    await detail(window).getByRole("button", { name: "TASK-1", exact: true }).click();
    await expect(taskRow(window, "TASK-1")).toHaveAttribute("aria-selected", "true");
  });
});

test("arrow keys move the selection and escape closes the panel", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-1").click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-1");
    await window.keyboard.press("ArrowDown");
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
    await expect(taskRow(window, "TASK-2")).toHaveAttribute("aria-selected", "true");
    await window.keyboard.press("Escape");
    await expect(detail(window)).toHaveCount(0);
  });
});

test("a task with threads lists them and opens the newest", async () => {
  await withApp({ alphaThreads: [BUILD, IMPLEMENTER] }, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-2").click();
    const threads = detail(window).locator(".backlog-thread");
    await expect(threads).toHaveCount(2);
    await expect(threads.nth(0)).toContainText("Implementer: Sidebar polish");
    await expect(threads.nth(1)).toContainText("Sidebar polish");
    await expect(threads.nth(1).getByLabel("Stage: Build")).toBeVisible();
    await expect(detail(window).getByRole("button", { name: "New thread" })).toBeVisible();
    await detail(window).getByRole("button", { name: "Open thread" }).click();
    await expect(window.locator(".chat-header__title")).toHaveText(IMPLEMENTER);
    await expect(window.getByTestId("backlog-view")).toHaveCount(0);
  });
});

test("start thread fills in new thread without sending", async () => {
  await withApp({ alphaThreads: [PLAIN] }, async ({ fixture, window }) => {
    const alpha = await waitForWorkspaceByPath(window, fixture.alpha);
    const countThreads = async () =>
      (await getDesktopState(window)).workspaces.find((entry) => entry.id === alpha.id)?.sessions
        .length;
    const before = await countThreads();
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-1").click();
    await detail(window).getByRole("button", { name: "Start thread" }).click();
    await expect(window.getByTestId("new-thread-composer")).toBeVisible();
    await expect(window.getByTestId("new-thread-project-picker")).toHaveText("alpha");
    await expect(window.getByLabel("New thread prompt")).toHaveValue(
      "Pick up TASK-1: Write the onboarding copy",
    );
    expect(await countThreads()).toBe(before);
  });
});

test("top bar task chip opens the task", async () => {
  await withApp({ alphaThreads: [BUILD] }, async ({ window }) => {
    await stagedThread(window, BUILD).locator(".session-row__select").click();
    await expect(window.locator(".chat-header__title")).toHaveText(BUILD);
    await window.getByTestId("topbar-task-chip").click();
    await expect(window.getByTestId("backlog-view")).toBeVisible();
    await expect(picker(window)).toHaveText("alpha");
    await expect(taskRow(window, "TASK-2")).toHaveAttribute("aria-selected", "true");
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
  });
});

test("a thread without a task id has no top bar chip", async () => {
  await withApp({ alphaThreads: [PLAIN] }, async ({ window }) => {
    await window
      .locator(".session-row", { hasText: PLAIN })
      .locator(".session-row__select")
      .click();
    await expect(window.locator(".chat-header__title")).toHaveText(PLAIN);
    await expect(window.getByTestId("topbar-task-chip")).toHaveCount(0);
  });
});

test("opening an unknown task id shows a not found notice", async () => {
  await withApp({ alphaThreads: [GONE] }, async ({ window }) => {
    await stagedThread(window, GONE).locator(".session-row__select").click();
    await expect(window.locator(".chat-header__title")).toHaveText(GONE);
    await window.getByTestId("topbar-task-chip").click();
    await expect(window.getByTestId("backlog-notice")).toHaveText(
      "TASK-404 was not found in alpha",
    );
    await expect(detail(window)).toHaveCount(0);
    await expect(taskRow(window, "TASK-2")).toBeVisible();
  });
});

test("sidebar task id opens the task in backlog", async () => {
  await withApp({ alphaThreads: [BUILD] }, async ({ window }) => {
    const button = stagedThread(window, BUILD).getByRole("button", {
      name: "Open TASK-2 in Backlog",
    });
    await expect(button).toHaveText("TASK-2");
    // The Backlog view is already open with a search that hides TASK-2.
    await openBacklogOn(window, "alpha");
    await window.getByLabel("Search tasks").fill("onboarding");
    await expect(taskRow(window, "TASK-2")).toHaveCount(0);
    await button.click();
    await expect(taskRow(window, "TASK-2")).toBeVisible();
    await expect(window.getByTestId("backlog-view")).toBeVisible();
    await expect(picker(window)).toHaveText("alpha");
    await expect(taskRow(window, "TASK-2")).toHaveAttribute("aria-selected", "true");
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
  });
});

test("clicking the title of a linked row still opens the thread", async () => {
  await withApp({ alphaThreads: [BUILD, PLAIN] }, async ({ window }) => {
    // Start from another thread, so the click is what selects the linked one.
    await window
      .locator(".session-row", { hasText: PLAIN })
      .locator(".session-row__select")
      .click();
    await expect(window.locator(".chat-header__title")).toHaveText(PLAIN);
    await stagedThread(window, BUILD).locator(".session-row__title").click();
    await expect(window.locator(".chat-header__title")).toHaveText(BUILD);
    await expect(window.getByTestId("backlog-view")).toHaveCount(0);
  });
});

test("the backlog view runs the bundled backlog", async () => {
  test.setTimeout(90_000);
  const repo = await makeGitWorkspace("bundled-backlog-view");
  await makeRealBacklog(repo, "Bundled task");
  const fixture = await createBacklogFixture();
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [repo],
    bundledTools: true,
    failWith: "stand-in backlog was run",
  });
  try {
    await replaceToolLaunchers(harness, {
      backlog: await readFile(join(fixture.fakeBinDir, "backlog"), "utf8"),
    });
    await openBacklog(window);
    await expect(window.getByTestId("backlog-list")).toBeVisible();
    await expect(window.locator(".backlog-row", { hasText: "Bundled task" })).toBeVisible();
    await expect(window.getByTestId("backlog-view")).not.toContainText("stand-in backlog was run");
    expect(await readFakeBacklogCalls(fixture)).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("the filter menu narrows the list and chips clear it", async () => {
  await withEpicApp(async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await window.getByTestId("backlog-filter").click();
    const typeItems = filterMenu(window)
      .getByRole("group", { name: "Type" })
      .getByRole("menuitemcheckbox");
    await expect(typeItems).toHaveText(["Epic", "Bug", "Feature"]);
    const visible = () =>
      window
        .locator(".backlog-row")
        .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-task-id")));

    await toggleFilter(window, "Type", "Epic");
    await expect.poll(visible).toEqual(["TASK-1"]);
    await toggleFilter(window, "Type", "Feature");
    await expect.poll(visible).toEqual(["TASK-1", "TASK-3"]);
    await toggleFilter(window, "Priority", "High");
    await expect.poll(visible).toEqual(["TASK-3"]);
    await expect(filterChips(window).locator(".backlog-filter-chip")).toHaveText([
      "Type: Epic",
      "Type: Feature",
      "Priority: High",
    ]);
    await closeFilterMenu(window);

    await filterChips(window).getByRole("button", { name: "Remove filter Priority: High" }).click();
    await expect.poll(visible).toEqual(["TASK-1", "TASK-3"]);

    await window.getByLabel("Search tasks").fill("changelog");
    await expect(window.getByTestId("backlog-no-tasks")).toHaveText("No tasks match");
    await window.getByLabel("Search tasks").fill("");
    await expect.poll(visible).toEqual(["TASK-1", "TASK-3"]);

    await window.getByRole("button", { name: "Board layout" }).click();
    await expect(window.locator(".backlog-card")).toHaveCount(2);
    await expect(taskCard(window, "TASK-1")).toBeVisible();
    await expect(taskCard(window, "TASK-3")).toBeVisible();

    await filterChips(window).getByRole("button", { name: "Clear all" }).click();
    await expect(filterChips(window)).toHaveCount(0);
    await expect(window.locator('.backlog-column[data-column="To Do"] .backlog-card')).toHaveCount(
      4,
    );
    await expect(
      window.locator('.backlog-column[data-column="In Progress"] .backlog-card'),
    ).toHaveCount(2);

    await window.getByRole("button", { name: "List layout" }).click();
    await toggleFilter(window, "Priority", "Low");
    await closeFilterMenu(window);
    await expect.poll(visible).toEqual(["TASK-5"]);
    await expect(taskRow(window, "TASK-7")).toHaveCount(0);
    await setShowDone(window);
    await expect.poll(visible).toEqual(["TASK-5", "TASK-7"]);
  });
});

test("filters survive a restart", async () => {
  const fixture = await createBacklogFixture();
  const first = await launchBacklogFixture(fixture);
  try {
    await openBacklogOn(first.window, "alpha");
    await toggleFilter(first.window, "Type", "Feature");
    await toggleFilter(first.window, "Readiness", "Blocked");
    await closeFilterMenu(first.window);
    await expect(backlogRows(first.window)).toHaveCount(1);
    await expect(taskRow(first.window, "TASK-3")).toBeVisible();
  } finally {
    await first.harness.close();
  }
  const second = await launchBacklogFixture(fixture);
  try {
    await openBacklog(second.window);
    await expect(filterChips(second.window).locator(".backlog-filter-chip")).toHaveText([
      "Type: Feature",
      "Readiness: Blocked",
    ]);
    await expect(backlogRows(second.window)).toHaveCount(1);
    await expect(taskRow(second.window, "TASK-3")).toBeVisible();
  } finally {
    await second.harness.close();
  }
});

function backlogRows(window: Page): Locator {
  return window.locator(".backlog-row");
}

test("a row shows type epic progress and parent", async () => {
  await withEpicApp(async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await expect(taskRow(window, "TASK-1").locator(".backlog-row__subtasks")).toHaveText(
      "1/2 subtasks",
    );
    const child = taskRow(window, "TASK-1.1");
    await expect(child.locator(".backlog-row__type")).toHaveText("Bug");
    await expect(child.locator(".backlog-row__parent")).toHaveText("TASK-1");
    await expect(taskRow(window, "TASK-3").locator(".backlog-row__type")).toHaveText("Feature");
    const plain = taskRow(window, "TASK-2");
    await expect(plain.locator(".backlog-row__type")).toHaveCount(0);
    await expect(plain.locator(".backlog-row__subtasks")).toHaveCount(0);
    await expect(plain.locator(".backlog-row__parent")).toHaveCount(0);
  });
});

test("parent and subtask links open those tasks", async () => {
  await withEpicApp(async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-1").click();
    await expect(detailProperty(window, "Parent")).toHaveCount(0);
    await expect(detailProperty(window, "Subtasks").getByRole("button")).toHaveText([
      "TASK-1.1",
      "TASK-1.2",
    ]);

    await expect(taskRow(window, "TASK-1.2")).toHaveCount(0);
    await detail(window).getByRole("button", { name: "TASK-1.2", exact: true }).click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-1.2");
    await expect(taskRow(window, "TASK-1.2")).toBeVisible();
    await expect(taskRow(window, "TASK-1.2")).toHaveAttribute("aria-selected", "true");

    await detailProperty(window, "Parent")
      .getByRole("button", { name: "TASK-1", exact: true })
      .click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-1");

    await toggleFilter(window, "Type", "Epic");
    await closeFilterMenu(window);
    await expect(taskRow(window, "TASK-1.1")).toHaveCount(0);
    await taskRow(window, "TASK-1").click();
    await detail(window).getByRole("button", { name: "TASK-1.1", exact: true }).click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-1.1");
    await expect(taskRow(window, "TASK-1.1")).toBeVisible();
    await expect(taskRow(window, "TASK-1.1")).toHaveAttribute("aria-selected", "true");
    await expect(filterChips(window)).toHaveCount(0);
  });
});

test("grouping by epic in the app", async () => {
  await withEpicApp(async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await sortButton(window).click();
    await expect(
      window.getByRole("group", { name: "Group by" }).getByRole("menuitemradio"),
    ).toHaveText(["Status", "Priority", "Milestone", "Type", "Epic", "No grouping"]);
    await window
      .getByRole("group", { name: "Group by" })
      .getByRole("menuitemradio", { name: "Epic", exact: true })
      .click();
    await expect(window.locator(".backlog-group__name")).toHaveText([
      "TASK-1: Write the onboarding copy",
      "No epic",
    ]);
    expect(await rowIds(window, "TASK-1: Write the onboarding copy")).toEqual([
      "TASK-1",
      "TASK-1.1",
    ]);
    await expect(
      window.locator('.backlog-group[data-group="No epic"] .backlog-group__count'),
    ).toHaveText("4");
  });
});

test("a real epic type is told apart from the epic filter", async () => {
  await withEpicApp(
    (fixture) => addFixtureTask(fixture.alpha, "TASK-8", "Typed epic", { type: "epic" }),
    async ({ window }) => {
      await openBacklogOn(window, "alpha");
      const visible = () =>
        window
          .locator(".backlog-row")
          .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-task-id")));
      await window.getByTestId("backlog-filter").click();
      await expect(
        filterMenu(window).getByRole("group", { name: "Type" }).getByRole("menuitemcheckbox"),
      ).toHaveText(["Epic", "Bug", "Epic (type)", "Feature"]);
      await toggleFilter(window, "Type", "Epic (type)");
      await expect.poll(visible).toEqual(["TASK-8"]);
      await expect(filterChips(window).locator(".backlog-filter-chip")).toHaveText([
        "Type: Epic (type)",
      ]);
      await toggleFilter(window, "Type", "Epic");
      await expect.poll(visible).toEqual(["TASK-1", "TASK-8"]);
      await expect(filterChips(window).locator(".backlog-filter-chip")).toHaveText([
        "Type: Epic",
        "Type: Epic (type)",
      ]);
      await closeFilterMenu(window);
      await filterChips(window)
        .getByRole("button", { name: "Remove filter Type: Epic (type)" })
        .click();
      await expect.poll(visible).toEqual(["TASK-1"]);
    },
  );
});

test("escape closes the filter menu from its button", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await window.getByTestId("backlog-filter").focus();
    await window.keyboard.press("Enter");
    await expect(window.getByRole("menu", { name: "Filter" })).toBeVisible();
    await window.keyboard.press("Escape");
    await expect(window.getByRole("menu", { name: "Filter" })).toHaveCount(0);
  });
});
