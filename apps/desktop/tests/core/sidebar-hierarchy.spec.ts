import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import { contrastRatio, themePresets, type ResolvedTheme } from "../../contracts/theme";
import {
  desktopShortcut,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  writeTinyPng,
  type DesktopHarness,
} from "../helpers/electron-app";
import type { SessionContext } from "../helpers/session-event-test-helpers";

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
  /** The second folder's path when `iconFolders` is set. */
  readonly plainWorkspacePath?: string;
  /** The session as the event helpers address it. */
  context(title: string): SessionContext;
}

interface SidebarOptions {
  /** Parents to open through their chevron, outermost first. */
  readonly expand?: readonly string[];
  /** Thread selected at launch. */
  readonly selected?: string;
  /** Gives the main folder a project icon, and adds a second folder with a thread and no icon. */
  readonly iconFolders?: boolean;
}

/**
 * Seeds the threads oldest first, nests them through `orchestrationChildren`, then pins
 * and archives through the real hover buttons. The sidebar is left with no row hovered.
 */
async function launchSidebar(
  grouping: "workspace" | "time",
  threads: readonly SeedThread[],
  options: SidebarOptions = {},
): Promise<SidebarFixture> {
  const userDataDir = await makeUserDataDir("pi-sidebar-hierarchy-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("sidebar-hierarchy");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  let plainWorkspacePath: string | undefined;
  if (options.iconFolders) {
    await mkdir(join(workspacePath, "build"), { recursive: true });
    await writeTinyPng(join(workspacePath, "build", "icon.png"));
    plainWorkspacePath = await makeWorkspace("sidebar-hierarchy-plain");
    await seedNamedTextSessionFixture(agentDir, plainWorkspacePath, {
      title: "Plain folder thread",
      userText: "hierarchy layout",
      assistantText: "Plain folder thread reply",
    });
  }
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
  // The list orders by last interaction, so give each thread its own second, oldest first.
  // Anchored just after local midnight, not before now, so every thread is in "Today"
  // however early in the local day the test runs; a time after now still counts as today.
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const lastInteractedAtBySession = Object.fromEntries(
    threads.map((thread, index) => [
      `${workspacePath}:${idOf(thread.title)}`,
      new Date(startOfToday.getTime() + (index + 1) * 1000).toISOString(),
    ]),
  );
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      threadGrouping: grouping,
      ...(options.selected ? { selectedSessionId: idOf(options.selected) } : {}),
      orchestrationChildren,
      lastInteractedAtBySession,
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: plainWorkspacePath ? [workspacePath, plainWorkspacePath] : [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  const row = (title: string) => window.locator(`.session-row[data-session-id="${idOf(title)}"]`);
  await expect(window.locator(".session-row").first()).toBeVisible();
  if (options.iconFolders) {
    // The project icon arrives after launch and moves the rows; hovering a row before that can
    // lose its hover controls under the pointer.
    const icon = window.locator(".workspace-row__project-icon").first();
    await expect(icon).toBeVisible();
    await expect
      .poll(() => icon.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  }
  for (const parent of options.expand ?? []) {
    // Tests that only need the children listed share this step; the default state itself
    // is asserted by the "parents are collapsed at launch" test.
    const expand = window.getByRole("button", {
      name: `Expand children of ${parent}`,
      exact: true,
    });
    if (await expand.count()) await expand.click();
    await expect(
      window.getByRole("button", { name: `Collapse children of ${parent}`, exact: true }),
    ).toBeVisible();
  }

  for (const thread of threads.filter((entry) => entry.pin)) {
    await row(thread.title).hover();
    await row(thread.title)
      .getByRole("button", { name: new RegExp(`^Pin ${thread.title}`) })
      .click();
    await expect(
      window.locator(`.session-list--pinned .session-row[data-session-id="${idOf(thread.title)}"]`),
    ).toBeVisible();
  }
  window.on("dialog", (dialog) => void dialog.accept());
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
  const context = (title: string): SessionContext => ({
    sessionRef: { workspaceId: workspacePath, sessionId: idOf(title) },
    workspace: {
      workspaceId: workspacePath,
      path: workspacePath,
      displayName: basename(workspacePath),
    },
    title,
  });
  return {
    harness,
    window,
    workspacePath,
    ...(plainWorkspacePath ? { plainWorkspacePath } : {}),
    row,
    context,
  };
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

test("a folder with a project icon lines up with one without", async () => {
  test.setTimeout(90_000);
  const { harness, window, workspacePath, plainWorkspacePath } = await launchSidebar(
    "workspace",
    [{ title: "Pinned one", pin: true }, { title: "Folder thread one" }],
    { iconFolders: true },
  );
  try {
    const iconFolder = window.locator(`.workspace-group[data-workspace-id="${workspacePath}"]`);
    const plainFolder = window.locator(
      `.workspace-group[data-workspace-id="${plainWorkspacePath}"]`,
    );
    const projectIcon = iconFolder.locator(".workspace-row__project-icon");
    await expect(projectIcon).toBeVisible();
    await expect
      .poll(() => projectIcon.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await expect(plainFolder.locator(".workspace-row__project-icon")).toHaveCount(0);
    await expect(plainFolder.locator(".session-row")).toHaveCount(1);

    const pinnedLabel = window.locator(".pinned-thread-group__head").getByText("Pinned", {
      exact: true,
    });
    const labelStart = await textStart(pinnedLabel);
    expectClose(await boxLeft(projectIcon), labelStart, "project icon vs Pinned label");
    expectClose(
      await textStart(plainFolder.locator(".workspace-row__name")),
      labelStart,
      "plain folder name vs Pinned label",
    );
    expectClose(
      await boxLeft(iconFolder.locator(".workspace-row__icon svg:visible")),
      await boxLeft(plainFolder.locator(".workspace-row__icon svg:visible")),
      "folder icon starts",
    );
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
  const { harness, row } = await launchSidebar(
    "workspace",
    [
      { title: "Plain parent" },
      { title: "Plain child", parent: "Plain parent" },
      { title: "[Build] Build parent" },
      { title: "Build child", parent: "[Build] Build parent" },
      { title: "Build grandchild", parent: "Build child" },
    ],
    { expand: ["Plain parent", "[Build] Build parent", "Build child"] },
  );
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
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Hidden oldest thread" },
      { title: "Expanded parent" },
      { title: "Expanded child", parent: "Expanded parent" },
      { title: "Newer thread one" },
      { title: "Newer thread two" },
      { title: "Newer thread three" },
      { title: "Newer thread four" },
    ],
    { expand: ["Expanded parent"] },
  );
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

/** Colour of the element's text and the opaque colour behind it, as #rrggbb. */
async function sampleTitle(
  title: Locator,
): Promise<{ readonly text: string; readonly background: string }> {
  return title.evaluate((element) => {
    type Rgba = [number, number, number, number];
    const parse = (value: string): Rgba => {
      const nums = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return [nums[0]!, nums[1]!, nums[2]!, nums[3] ?? 1];
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => {
      const alpha = top[3] + bottom[3] * (1 - top[3]);
      if (alpha === 0) return [0, 0, 0, 0];
      const mix = (i: 0 | 1 | 2) =>
        (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / alpha;
      return [mix(0), mix(1), mix(2), alpha];
    };
    const hex = (color: Rgba) =>
      `#${[color[0], color[1], color[2]].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
    const layers: Rgba[] = [];
    for (let el: Element | null = element; el; el = el.parentElement) {
      layers.push(parse(getComputedStyle(el).backgroundColor));
    }
    let background: Rgba = [255, 255, 255, 1];
    for (const layer of layers.reverse()) background = over(layer, background);
    return {
      text: hex(over(parse(getComputedStyle(element).color), background)),
      background: hex(background),
    };
  });
}

async function choosePreset(window: Page, variant: ResolvedTheme, presetId: string, name: string) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Appearance", exact: true }).click();
  await window
    .getByRole("radio", { name: variant === "light" ? "Light" : "Dark", exact: true })
    .click();
  await window.getByLabel("Color preset").selectOption({ label: name });
  await expect(window.getByLabel("Color preset")).toHaveValue(presetId);
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.locator(".main")).toBeVisible();
}

test("worker titles are fainter but legible", async () => {
  test.setTimeout(300_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Other thread" },
      { title: "Parent thread" },
      { title: "Worker thread", parent: "Parent thread" },
    ],
    { expand: ["Parent thread"], selected: "Other thread" },
  );
  try {
    for (const variant of ["light", "dark"] as const) {
      for (const preset of themePresets) {
        await choosePreset(window, variant, preset.id, preset.name);
        await expect(row("Worker thread")).toBeVisible();
        await window.mouse.move(1, 1);
        await window.evaluate(() =>
          Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
        );
        const parent = await sampleTitle(row("Parent thread").locator(".session-row__title"));
        const worker = await sampleTitle(row("Worker thread").locator(".session-row__title"));
        const parentRatio = contrastRatio(parent.text, parent.background);
        const workerRatio = contrastRatio(worker.text, worker.background);
        const label = `${preset.id} ${variant}: worker ${worker.text} on ${worker.background}, parent ${parent.text}`;
        expect(workerRatio, `${label}: worker contrast`).toBeGreaterThanOrEqual(4.5);
        expect(
          parentRatio / workerRatio,
          `${label}: parent over worker contrast`,
        ).toBeGreaterThanOrEqual(1.4);
      }
    }
  } finally {
    await harness.close();
  }
});

test("selected worker title is full strength", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Other thread" },
      { title: "Parent thread" },
      { title: "Worker thread", parent: "Parent thread" },
    ],
    { expand: ["Parent thread"] },
  );
  try {
    await row("Worker thread").locator(".session-row__select").click();
    await expect(row("Worker thread")).toHaveClass(/session-row--active/);
    await window.mouse.move(1, 1);
    await window.evaluate(() =>
      Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
    );
    const color = (title: string) =>
      row(title)
        .locator(".session-row__title")
        .evaluate((el) => getComputedStyle(el).color);
    expect(await color("Worker thread")).toBe(await color("Other thread"));
  } finally {
    await harness.close();
  }
});

const EXPAND = (title: string) => ({ name: `Expand children of ${title}`, exact: true });
const COLLAPSE = (title: string) => ({ name: `Collapse children of ${title}`, exact: true });

test("parents are collapsed at launch", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Other thread" },
      { title: "Parent thread" },
      { title: "Worker one", parent: "Parent thread" },
      { title: "Worker two", parent: "Parent thread" },
    ],
    { selected: "Other thread" },
  );
  try {
    await expect(window.getByRole("button", EXPAND("Parent thread"))).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(row("Worker one")).toHaveCount(0);
    await expect(row("Worker two")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("expanded parent stays expanded", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Other thread" },
      { title: "Parent thread" },
      { title: "Worker one", parent: "Parent thread" },
    ],
    { selected: "Other thread" },
  );
  try {
    await expect(row("Worker one")).toHaveCount(0);
    await window.getByRole("button", EXPAND("Parent thread")).click();
    await expect(row("Worker one")).toBeVisible();
    await row("Other thread").locator(".session-row__select").click();
    await expect(row("Other thread")).toHaveClass(/session-row--active/);
    await row("Other thread").hover();
    await row("Other thread")
      .getByRole("button", { name: /^Pin Other thread/ })
      .click();
    await expect(row("Other thread")).toHaveAttribute("data-session-pinned", "true");
    await row("Other thread").hover();
    await row("Other thread")
      .getByRole("button", { name: /^Unpin Other thread/ })
      .click();
    await expect(row("Other thread")).toHaveAttribute("data-session-pinned", "false");
    await expect(window.getByRole("button", COLLAPSE("Parent thread"))).toBeVisible();
    await expect(row("Worker one")).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("selecting a hidden child reveals it", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Other thread" },
      { title: "Parent thread" },
      { title: "Hidden worker", parent: "Parent thread" },
    ],
    { selected: "Other thread" },
  );
  try {
    await expect(window.getByRole("button", EXPAND("Parent thread"))).toBeVisible();
    await expect(row("Hidden worker")).toHaveCount(0);
    await window.keyboard.press(desktopShortcut("K"));
    await expect(window.getByTestId("command-palette")).toBeVisible();
    await window.keyboard.type("Hidden worker");
    await expect(window.getByTestId("command-palette").getByRole("option").first()).toContainText(
      "Hidden worker",
    );
    await window.keyboard.press("Enter");
    await expect(window.getByRole("button", COLLAPSE("Parent thread"))).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(row("Hidden worker")).toBeVisible();
    await expect(row("Hidden worker")).toHaveClass(/session-row--active/);
  } finally {
    await harness.close();
  }
});

test("chevron is spaced from the status slot", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [{ title: "Parent thread" }, { title: "Worker one", parent: "Parent thread" }],
    { selected: "Parent thread" },
  );
  try {
    const gap = () =>
      row("Parent thread").evaluate((element) => {
        const icon = element.querySelector(".session-row__tree-toggle svg");
        const leading = element.querySelector(".session-row__leading");
        if (!icon || !leading) throw new Error("Missing chevron or status slot");
        return leading.getBoundingClientRect().left - icon.getBoundingClientRect().right;
      });
    expect(await gap(), "collapsed gap").toBeGreaterThanOrEqual(6);
    await window.getByRole("button", EXPAND("Parent thread")).click();
    await expect(row("Worker one")).toBeVisible();
    expect(await gap(), "expanded gap").toBeGreaterThanOrEqual(6);
  } finally {
    await harness.close();
  }
});

test("hover actions are square with a centred icon", async () => {
  test.setTimeout(90_000);
  const { harness, row } = await launchSidebar("workspace", [{ title: "Plain thread" }]);
  try {
    const target = row("Plain thread");
    await target.hover();
    const actions = target.locator(".session-row__action");
    await expect(actions.first()).toBeVisible();
    const count = await actions.count();
    expect(count).toBeGreaterThanOrEqual(2);
    for (let index = 0; index < count; index += 1) {
      const measured = await actions.nth(index).evaluate((button) => {
        const box = button.getBoundingClientRect();
        const icon = button.querySelector("svg")?.getBoundingClientRect();
        if (!icon) throw new Error("Action has no icon");
        return {
          width: box.width,
          height: box.height,
          dx: icon.left + icon.width / 2 - (box.left + box.width / 2),
          dy: icon.top + icon.height / 2 - (box.top + box.height / 2),
        };
      });
      expectClose(measured.width, measured.height, `action ${index} width vs height`);
      expectClose(measured.dx, 0, `action ${index} horizontal icon offset`);
      expectClose(measured.dy, 0, `action ${index} vertical icon offset`);
    }
  } finally {
    await harness.close();
  }
});

test("hidden workers get no shortcut slot", async () => {
  test.setTimeout(90_000);
  const { harness, row, window } = await launchSidebar(
    "workspace",
    [
      { title: "Next thread" },
      { title: "Parent thread" },
      { title: "Hidden worker", parent: "Parent thread" },
    ],
    { selected: "Parent thread" },
  );
  try {
    await expect(row("Parent thread")).toHaveClass(/session-row--active/);
    await expect(row("Hidden worker")).toHaveCount(0);
    await window.keyboard.press(desktopShortcut("2"));
    await expect(row("Next thread")).toHaveClass(/session-row--active/);

    // With the sidebar hidden the shortcut order is built without it; the same slots hold.
    await row("Parent thread").locator(".session-row__select").click();
    await expect(row("Parent thread")).toHaveClass(/session-row--active/);
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await window.keyboard.press(desktopShortcut("2"));
    await expect(window.locator(".chat-header__title")).toHaveText("Next thread");
    await window.keyboard.press(desktopShortcut("B"));
    await expect(window.locator(".sidebar")).toHaveCount(1);
    await row("Parent thread").locator(".session-row__select").click();
    await expect(row("Parent thread")).toHaveClass(/session-row--active/);

    await window.getByRole("button", EXPAND("Parent thread")).click();
    await expect(row("Hidden worker")).toBeVisible();
    await window.keyboard.press(desktopShortcut("2"));
    await expect(row("Hidden worker")).toHaveClass(/session-row--active/);
  } finally {
    await harness.close();
  }
});
