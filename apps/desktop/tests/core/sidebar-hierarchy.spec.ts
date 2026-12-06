import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  type DesktopHarness,
} from "../helpers/electron-app";

interface SeedThread {
  readonly title: string;
  /** Title of the thread this one nests under. */
  readonly parent?: string;
  /** Thread to pin through the row's hover button once the sidebar is up. */
  readonly pin?: boolean;
  /** Thread to archive through the row's hover button once the sidebar is up. */
  readonly archive?: boolean;
}

interface SidebarFixture {
  readonly harness: DesktopHarness;
  readonly window: Page;
  readonly workspacePath: string;
  /** The row of the thread with this title, wherever the sidebar draws it. */
  row(title: string): Locator;
}

/**
 * Seeds the threads oldest first, nests them through `orchestrationChildren`, then pins
 * and archives through the real hover buttons. The sidebar is left with no row hovered.
 */
async function launchSidebar(
  grouping: "workspace" | "time",
  threads: readonly SeedThread[],
): Promise<SidebarFixture> {
  const userDataDir = await makeUserDataDir("pi-sidebar-hierarchy-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("sidebar-hierarchy");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const sessionIds = new Map<string, string>();
  for (const thread of threads) {
    const fixture = await seedNamedTextSessionFixture(agentDir, workspacePath, {
      title: thread.title,
      userText: "hierarchy layout",
      assistantText: `${thread.title} reply`,
    });
    sessionIds.set(thread.title, fixture.sessionId);
  }
  const idOf = (title: string): string => {
    const id = sessionIds.get(title);
    if (!id) throw new Error(`No seeded thread titled ${title}`);
    return id;
  };
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const orchestrationChildren: OrchestrationChildThread[] = threads.flatMap((thread, index) =>
    thread.parent
      ? [
          {
            id: `child-${index}`,
            parentWorkspaceId: workspacePath,
            parentSessionId: idOf(thread.parent),
            childWorkspaceId: workspacePath,
            childSessionId: idOf(thread.title),
            title: thread.title,
            goal: "hierarchy layout",
            status: "complete" as const,
            latestTranscript: "fixture",
            transcript: [],
            evidence: [],
            createdAt: iso,
            updatedAt: iso,
          },
        ]
      : [],
  );
  // The list orders by last interaction, so give each thread its own minute, oldest first.
  const lastInteractedAtBySession = Object.fromEntries(
    threads.map((thread, index) => [
      `${workspacePath}:${idOf(thread.title)}`,
      new Date(now - (threads.length - index) * 60_000).toISOString(),
    ]),
  );
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      threadGrouping: grouping,
      orchestrationChildren,
      lastInteractedAtBySession,
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  const row = (title: string) => window.locator(`.session-row[data-session-id="${idOf(title)}"]`);
  await expect(window.locator(".session-row").first()).toBeVisible();

  for (const thread of threads.filter((entry) => entry.pin)) {
    await row(thread.title).hover();
    await row(thread.title)
      .getByRole("button", { name: new RegExp(`^Pin ${thread.title}`) })
      .click();
    await expect(
      window.locator(`.session-list--pinned .session-row[data-session-id="${idOf(thread.title)}"]`),
    ).toBeVisible();
  }
  for (const thread of threads.filter((entry) => entry.archive)) {
    await row(thread.title).hover();
    await row(thread.title)
      .getByRole("button", { name: new RegExp(`^Archive ${thread.title}`) })
      .click();
  }
  if (threads.some((entry) => entry.archive)) {
    await window.locator(".archived-thread-group__toggle").click();
    // The chevron rotates open; a box measured mid-turn is wider than its layout box.
    await window
      .locator(".archived-thread-group__chevron")
      .evaluate((chevron) =>
        Promise.all(chevron.getAnimations().map((animation) => animation.finished)),
      );
    for (const thread of threads.filter((entry) => entry.archive)) {
      await expect(
        window.locator(
          `.session-list--archived .session-row[data-session-id="${idOf(thread.title)}"]`,
        ),
      ).toBeVisible();
    }
  }
  await window.mouse.move(2, 2);
  return { harness, window, workspacePath, row };
}

/** Left edge of an element's box, in window pixels. */
function boxLeft(locator: Locator): Promise<number> {
  return locator.evaluate((element) => element.getBoundingClientRect().left);
}

/** Left edge of the first visible text under the element. Boxes include padding; text does not. */
function textStart(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      const first = text.search(/\S/);
      if (first < 0) continue;
      const range = document.createRange();
      range.setStart(node, first);
      range.setEnd(node, first + 1);
      const rect = range.getClientRects()[0];
      if (rect) return rect.left;
    }
    throw new Error("Element has no visible text");
  });
}

function titleStart(row: Locator): Promise<number> {
  return textStart(row.locator(".session-row__title"));
}

function expectClose(actual: number, expected: number, what: string): void {
  expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(1);
}

test("section headers line up in workspace grouping", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSidebar("workspace", [
    { title: "Archived one", archive: true },
    { title: "Pinned one", pin: true },
    { title: "Folder thread one" },
    { title: "Folder thread two" },
  ]);
  try {
    const folderIcon = window.locator(".workspace-row__icon svg:visible");
    const folderLabel = window.locator(".workspace-row__name");
    const pinnedIcon = window.locator(".pinned-thread-group__head svg");
    const pinnedLabel = window.locator(".pinned-thread-group__head").getByText("Pinned", {
      exact: true,
    });
    const archivedIcon = window.locator(".archived-thread-group__chevron svg");
    const archivedLabel = window.locator(".archived-thread-group__toggle").getByText("Archived", {
      exact: true,
    });

    const iconStarts = [
      await boxLeft(folderIcon),
      await boxLeft(pinnedIcon),
      await boxLeft(archivedIcon),
    ];
    expectClose(iconStarts[1]!, iconStarts[0]!, "Pinned icon vs folder icon");
    expectClose(iconStarts[2]!, iconStarts[0]!, "Archived chevron vs folder icon");

    const labelStarts = [
      await textStart(folderLabel),
      await textStart(pinnedLabel),
      await textStart(archivedLabel),
    ];
    expectClose(labelStarts[1]!, labelStarts[0]!, "Pinned label vs folder label");
    expectClose(labelStarts[2]!, labelStarts[0]!, "Archived label vs folder label");
  } finally {
    await harness.close();
  }
});

test("section headers line up in time grouping", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchSidebar("time", [
    { title: "Archived one", archive: true },
    { title: "Pinned one", pin: true },
    { title: "Today thread one" },
    { title: "Today thread two" },
  ]);
  try {
    const todayLabel = window.locator(".recency-thread-group__head", { hasText: "Today" });
    const pinnedLabel = window.locator(".pinned-thread-group__head").getByText("Pinned", {
      exact: true,
    });
    const archivedLabel = window.locator(".archived-thread-group__toggle").getByText("Archived", {
      exact: true,
    });
    const today = await textStart(todayLabel);
    expectClose(await textStart(pinnedLabel), today, "Pinned label vs Today label");
    expectClose(await textStart(archivedLabel), today, "Archived label vs Today label");
  } finally {
    await harness.close();
  }
});

test("top-level titles line up in workspace grouping", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar("workspace", [
    { title: "Archived thread", archive: true },
    { title: "Pinned thread", pin: true },
    { title: "Plain thread" },
    { title: "[Done] Finished thread" },
    { title: "[Review] Review parent" },
    { title: "Review child", parent: "[Review] Review parent" },
    { title: "[Build] Build parent" },
    { title: "Build child", parent: "[Build] Build parent" },
  ]);
  try {
    const titles = [
      "Plain thread",
      "[Build] Build parent",
      "[Review] Review parent",
      "[Done] Finished thread",
      "Pinned thread",
      "Archived thread",
    ];
    const starts = new Map<string, number>();
    for (const title of titles) starts.set(title, await titleStart(row(title)));
    const reference = starts.get("Plain thread")!;
    for (const [title, start] of starts) expectClose(start, reference, `${title} title start`);
    const folderLabel = await textStart(window.locator(".workspace-row__name"));
    expect(reference - folderLabel, "title start right of folder label").toBeGreaterThanOrEqual(12);
  } finally {
    await harness.close();
  }
});

test("top-level titles line up in time grouping", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar("time", [
    { title: "Archived thread", archive: true },
    { title: "Plain thread" },
    { title: "[Review] Review parent" },
    { title: "Review child", parent: "[Review] Review parent" },
    { title: "[Build] Build parent" },
    { title: "Build child", parent: "[Build] Build parent" },
  ]);
  try {
    const titles = [
      "Plain thread",
      "[Build] Build parent",
      "[Review] Review parent",
      "Archived thread",
    ];
    const starts = new Map<string, number>();
    for (const title of titles) starts.set(title, await titleStart(row(title)));
    const reference = starts.get("Plain thread")!;
    for (const [title, start] of starts) expectClose(start, reference, `${title} title start`);
    const todayLabel = await textStart(
      window.locator(".recency-thread-group__head", { hasText: "Today" }),
    );
    expect(reference - todayLabel, "title start right of Today label").toBeGreaterThanOrEqual(12);
  } finally {
    await harness.close();
  }
});

test("each nesting level indents by the same step", async () => {
  test.setTimeout(90_000);
  const { harness, row } = await launchSidebar("workspace", [
    { title: "Plain parent" },
    { title: "Plain child", parent: "Plain parent" },
    { title: "[Build] Build parent" },
    { title: "Build child", parent: "[Build] Build parent" },
    { title: "Build grandchild", parent: "Build child" },
  ]);
  try {
    const buildParent = await titleStart(row("[Build] Build parent"));
    const buildChild = await titleStart(row("Build child"));
    const grandchild = await titleStart(row("Build grandchild"));
    const plainChild = await titleStart(row("Plain child"));
    const step = buildChild - buildParent;
    expect(step, "child minus parent title start").toBeGreaterThanOrEqual(12);
    expect(step, "child minus parent title start").toBeLessThanOrEqual(24);
    expectClose(grandchild - buildChild, step, "grandchild step");
    expectClose(plainChild, buildChild, "plain parent's child vs Build parent's child");
  } finally {
    await harness.close();
  }
});

test("show more lines up with top-level titles", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar("workspace", [
    { title: "Hidden oldest thread" },
    { title: "Expanded parent" },
    { title: "Expanded child", parent: "Expanded parent" },
    { title: "Newer thread one" },
    { title: "Newer thread two" },
    { title: "Newer thread three" },
    { title: "Newer thread four" },
  ]);
  try {
    await expect(row("Hidden oldest thread")).toHaveCount(0);
    await expect(row("Expanded child")).toBeVisible();
    const showMore = window.getByRole("button", { name: /^Show more/ });
    await expect(showMore).toBeVisible();
    const topLevel = await titleStart(row("Newer thread one"));
    expectClose(await titleStart(row("Expanded parent")), topLevel, "Expanded parent title start");
    expectClose(await textStart(showMore), topLevel, "Show more text start");
  } finally {
    await harness.close();
  }
});

test("stage badge sits between title and time", async () => {
  test.setTimeout(90_000);
  const { harness, row } = await launchSidebar("workspace", [
    { title: "[Done] Finished task" },
    { title: "[Build] Short title" },
  ]);
  try {
    for (const title of ["[Build] Short title", "[Done] Finished task"]) {
      const current = row(title);
      const titleBox = await current.locator(".session-row__title").boundingBox();
      const badgeBox = await current.locator(".session-row__stage").boundingBox();
      const timeBox = await current.locator(".session-row__time").boundingBox();
      expect(titleBox, `${title} title box`).not.toBeNull();
      expect(badgeBox, `${title} badge box`).not.toBeNull();
      expect(timeBox, `${title} time box`).not.toBeNull();
      expect(
        badgeBox!.x,
        `${title}: badge left ${badgeBox!.x} vs title right ${titleBox!.x + titleBox!.width}`,
      ).toBeGreaterThanOrEqual(titleBox!.x + titleBox!.width - 0.5);
      expect(
        badgeBox!.x + badgeBox!.width,
        `${title}: badge right vs time left ${timeBox!.x}`,
      ).toBeLessThanOrEqual(timeBox!.x + 0.5);
    }
  } finally {
    await harness.close();
  }
});

test("long title truncates before the stage badge", async () => {
  test.setTimeout(90_000);
  const longTitle = `[Review] ${"A very long review thread title ".repeat(12).trim()}`;
  const { harness, row } = await launchSidebar("workspace", [{ title: longTitle }]);
  try {
    const current = row(longTitle);
    const title = current.locator(".session-row__title");
    const truncation = await title.evaluate((element) => ({
      clipped: element.scrollWidth > element.clientWidth,
      overflow: getComputedStyle(element).overflow,
      textOverflow: getComputedStyle(element).textOverflow,
    }));
    expect(truncation, "title is clipped with an ellipsis").toEqual({
      clipped: true,
      overflow: "hidden",
      textOverflow: "ellipsis",
    });
    const titleBox = await title.boundingBox();
    const badgeBox = await current.locator(".session-row__stage").boundingBox();
    const rowBox = await current.boundingBox();
    expect(titleBox && badgeBox && rowBox, "boxes exist").toBeTruthy();
    expect(
      badgeBox!.x,
      `badge left ${badgeBox!.x} vs title right ${titleBox!.x + titleBox!.width}`,
    ).toBeGreaterThanOrEqual(titleBox!.x + titleBox!.width - 0.5);
    expect(badgeBox!.x, "badge inside row, left").toBeGreaterThanOrEqual(rowBox!.x);
    expect(badgeBox!.x + badgeBox!.width, "badge inside row, right").toBeLessThanOrEqual(
      rowBox!.x + rowBox!.width,
    );
  } finally {
    await harness.close();
  }
});
