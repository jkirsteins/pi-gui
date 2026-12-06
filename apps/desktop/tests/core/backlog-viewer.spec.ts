import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addFixtureTask,
  createBacklogFixture,
  launchBacklogFixture,
  readFakeBacklogCalls,
  writeBacklogFixture,
  type BacklogFixture,
} from "../helpers/backlog-fixtures";
import {
  assertExists,
  createSessionViaIpc,
  getDesktopState,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";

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

test("backlog nav item is shown when a repository has a backlog", async () => {
  await withApp({}, async ({ fixture, window }) => {
    // The default fixture registers alpha, beta and gamma; use only alpha here.
    void fixture;
    const items = window.locator(".sidebar__nav .sidebar__nav-item");
    const labels = await items.allInnerTexts();
    const scheduled = labels.findIndex((label) => label.trim() === "Scheduled");
    await expect(items.nth(scheduled + 1)).toHaveText("Backlog");
    await window.getByRole("button", { name: "Backlog", exact: true }).click();
    await expect(window.getByRole("heading", { name: "Backlog", exact: true })).toBeVisible();
  });
});

test("backlog nav item is hidden without any backlog", async () => {
  const fixture = await createBacklogFixture();
  const { harness, window } = await launchBacklogFixture(fixture, {
    repositories: [fixture.gamma],
  });
  try {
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

test("backlog opens on the selected thread's repository", async () => {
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
  const state = await window.evaluate(
    (workspaceId) => globalThis.window.piApp.createWorktree({ workspaceId }),
    root.id,
  );
  const linked = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  assertExists(linked, "Expected the new worktree to be selected");
  expect(linked.rootWorkspaceId).toBe(root.id);
  return linked;
}

test("a worktree shows its repository's backlog", async () => {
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
      await window.getByRole("button", { name: "Threads", exact: true }).click();
      await expect(window.getByTestId("backlog-view")).toHaveCount(0);
      await expect(window.getByRole("button", { name: "Threads", exact: true })).toHaveClass(
        /sidebar__nav-item--active/,
      );
      await expect(window.locator(".session-row", { hasText: PLAIN })).toBeVisible();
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

test("a list row shows the task's metadata", async () => {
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
    await expect(properties).toContainText("Created");
    await expect(properties).toContainText("Updated");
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
    await expect(comments.locator("time")).toHaveCount(2);
    await expect(comments.nth(0).locator("time")).not.toHaveText("");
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

test("clicking a dependency opens that task", async () => {
  await withApp({}, async ({ window }) => {
    await openBacklogOn(window, "alpha");
    await taskRow(window, "TASK-2").click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
    await detail(window).getByRole("button", { name: "TASK-1", exact: true }).click();
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-1");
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
    await button.click();
    await expect(window.getByTestId("backlog-view")).toBeVisible();
    await expect(picker(window)).toHaveText("alpha");
    await expect(taskRow(window, "TASK-2")).toHaveAttribute("aria-selected", "true");
    await expect(window.getByTestId("backlog-detail-id")).toHaveText("TASK-2");
  });
});

test("clicking the title of a linked row still opens the thread", async () => {
  await withApp({ alphaThreads: [BUILD] }, async ({ window }) => {
    await stagedThread(window, BUILD).locator(".session-row__title").click();
    await expect(window.locator(".chat-header__title")).toHaveText(BUILD);
    await expect(window.getByTestId("backlog-view")).toHaveCount(0);
  });
});
