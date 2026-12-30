import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForTimelineLayout,
} from "../helpers/electron-app";
import { askWithRecord } from "../helpers/question-cards";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function ask(
  harness: Harness,
  sessionRef: SessionRef,
  request: Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"],
): Promise<void> {
  await askWithRecord(harness, sessionRef, request);
}

const outline = {
  detailNoun: { one: "scenario", other: "scenarios" },
  groups: [
    {
      title: "greeting",
      markdown: "Greets people.",
      items: [
        {
          title: "Hello",
          markdown: "The system SHALL say hello.",
          details: [
            { title: "Known user", markdown: "WHEN the user is known, THEN it says their name." },
            { title: "Unknown user", markdown: "WHEN the user is unknown, THEN it says hello." },
          ],
        },
        {
          title: "Goodbye",
          badge: "Modified",
          markdown: "The system SHALL say goodbye.",
          details: [{ title: "Leaving", markdown: "WHEN the user leaves, THEN it says bye." }],
        },
      ],
    },
    {
      title: "farewell",
      markdown: "",
      items: [
        { title: "Wave", badge: "Removed", markdown: "Reason: no longer needed.", details: [] },
      ],
    },
  ],
};

const itemTexts = [
  "The system SHALL say hello.",
  "The system SHALL say goodbye.",
  "Reason: no longer needed.",
];
const detailTexts = ["WHEN the user is known", "WHEN the user is unknown", "WHEN the user leaves"];

async function expectTexts(scope: Locator, texts: readonly string[], visible: boolean) {
  for (const text of texts) {
    const match = scope.getByText(text);
    if (visible) await expect(match).toBeVisible();
    else await expect(match).toBeHidden();
  }
}

async function askOutlined(harness: Harness, window: Page): Promise<void> {
  const sessionRef = await selectedSessionRef(window);
  await ask(harness, sessionRef, {
    kind: "confirm",
    requestId: "approve-outline",
    title: "Approve design: Outline",
    message: "The fallback summary",
    tabs: [
      { label: "Proposal", markdown: "Proposal text" },
      { label: "Specs (3 scenarios)", markdown: "Specs markdown", outline },
    ],
  });
  const card = window.getByTestId("question-record");
  await expect(card).toBeVisible();
  await waitForTimelineLayout(window);
  await card.getByRole("tab", { name: "Specs (3 scenarios)" }).click();
}

async function setSpecLayout(window: Page, layout: "folded" | "outline"): Promise<void> {
  await window.evaluate((value) => {
    globalThis.localStorage.setItem("pi-gui:approval-spec-layout", value);
  }, layout);
}

async function launchWithThread(layout?: "outline") {
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("approval-spec-layout")],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Asking thread");
  if (layout) await setSpecLayout(window, layout);
  return { harness, window };
}

test("an outlined tab folds its scenarios and opens them in place", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread();
  try {
    await askOutlined(harness, window);
    const panel = window.getByTestId("question-record").getByRole("tabpanel");

    for (const title of ["greeting", "farewell"]) {
      await expect(panel.getByRole("heading", { level: 3, name: title })).toBeVisible();
    }
    for (const title of ["Hello", "Goodbye", "Wave"]) {
      await expect(panel.getByRole("heading", { level: 4, name: new RegExp(title) })).toBeVisible();
    }
    await expect(panel).toContainText("Modified");
    await expect(panel).toContainText("Removed");
    await expectTexts(panel, itemTexts, true);
    const text = await panel.innerText();
    expect(text.indexOf("greeting")).toBeLessThan(text.indexOf("Greets people."));
    expect(text.indexOf("Greets people.")).toBeLessThan(text.indexOf("Hello"));
    await expectTexts(panel, detailTexts, false);

    const hello = panel.getByRole("button", { name: "2 scenarios" });
    await expect(hello).toHaveAttribute("aria-expanded", "false");
    await hello.click();
    await expect(hello).toHaveAttribute("aria-expanded", "true");
    await expectTexts(panel, detailTexts.slice(0, 2), true);
    await expectTexts(panel, detailTexts.slice(2), false);

    await hello.focus();
    await window.keyboard.press("Enter");
    await expect(hello).toHaveAttribute("aria-expanded", "false");
    await expectTexts(panel, detailTexts, false);

    await panel.getByRole("button", { name: "Expand all" }).click();
    await expectTexts(panel, detailTexts, true);
    await expect(panel.getByRole("button", { name: "Collapse all" })).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("two panes list the requirements and show the selected one beside the list", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread("outline");
  try {
    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setSize(1480, 980),
    );
    await askOutlined(harness, window);
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    const list = panel.getByRole("listbox", { name: "Requirements" });
    await expect(list).toBeVisible();
    const options = list.getByRole("option");
    await expect(options).toHaveCount(3);
    await expect(list.getByRole("group", { name: "greeting" }).getByRole("option")).toHaveText([
      /^Hello.*2 scenarios$/,
      /^Goodbye.*Modified.*1 scenario$/,
    ]);
    await expect(list.getByRole("group", { name: "farewell" }).getByRole("option")).toHaveText([
      /^Wave.*Removed.*0 scenarios$/,
    ]);

    const detail = panel.getByRole("region");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(detail).toContainText("greeting");
    await expect(detail).toContainText("Greets people.");
    await expect(detail).toContainText("The system SHALL say hello.");
    await expect(detail).toContainText("Known user");
    await expect(detail).toContainText("Unknown user");
    await expect(detail).toContainText("WHEN the user is known");
    await expect(detail).toContainText("WHEN the user is unknown");

    const listBox = await list.boundingBox();
    const detailBox = await detail.boundingBox();
    if (!listBox || !detailBox) throw new Error("Expected the list and the detail to be laid out");
    expect(detailBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width - 1);
    expect(detailBox.y).toBeLessThan(listBox.y + listBox.height);
    expect(listBox.y).toBeLessThan(detailBox.y + detailBox.height);

    await options.nth(2).click();
    await expect(options.nth(2)).toBeFocused();
    await expect(detail).toContainText("Reason: no longer needed.");
    await expect(detail).not.toContainText("The system SHALL say hello.");

    await window.keyboard.press("ArrowUp");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(options.nth(1)).toBeFocused();
    await expect(detail).toContainText("The system SHALL say goodbye.");
  } finally {
    await harness.close();
  }
});

test("two panes show a capability without requirements and start each selection at the top", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread("outline");
  try {
    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setSize(1480, 980),
    );
    const body = (title: string) =>
      Array.from({ length: 60 }, (_, n) => `${title} body line ${n + 1}`).join("\n\n");
    const sessionRef = await selectedSessionRef(window);
    await ask(harness, sessionRef, {
      kind: "confirm",
      requestId: "approve-panes-extra",
      title: "Approve design: Panes",
      message: "The fallback summary",
      tabs: [
        { label: "Proposal", markdown: "Proposal text" },
        {
          label: "Specs",
          markdown: "Specs markdown",
          outline: {
            detailNoun: { one: "scenario", other: "scenarios" },
            groups: [
              {
                title: "long",
                markdown: "",
                items: [
                  { title: "First", markdown: body("First"), details: [] },
                  { title: "Second", markdown: body("Second"), details: [] },
                ],
              },
              {
                title: "renamed",
                markdown: "## RENAMED Requirements\n\n- FROM: Old name\n- TO: New name",
                items: [],
              },
            ],
          },
        },
      ],
    });
    const card = window.getByTestId("question-record");
    await expect(card).toBeVisible();
    await waitForTimelineLayout(window);
    await card.getByRole("tab", { name: "Specs" }).click();
    const panel = card.getByRole("tabpanel");
    const list = panel.getByRole("listbox", { name: "Requirements" });
    const options = list.getByRole("option");
    const detail = panel.getByRole("region");
    await expect(options).toHaveCount(3);
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(options.nth(0)).toContainText("0 scenarios");
    await expect(list.getByRole("group", { name: "renamed" })).toHaveCount(0);

    await detail.evaluate((element) => {
      element.scrollTop = 500;
    });
    expect(await detail.evaluate((element) => element.scrollTop)).toBe(500);
    await options.nth(1).click();
    await expect(detail).toContainText("Second body line 1");
    expect(await detail.evaluate((element) => element.scrollTop)).toBe(0);

    await options.nth(2).click();
    await expect(detail.getByRole("heading", { level: 4, name: "renamed" })).toBeVisible();
    await expect(detail).toContainText("FROM: Old name");
    await expect(detail).toContainText("TO: New name");
  } finally {
    await harness.close();
  }
});

test("a narrow transcript shows folded scenarios even with two panes chosen", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread("outline");
  try {
    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setSize(640, 800),
    );
    // In a window this narrow the sidebar is a drawer over the transcript; close it.
    if (await window.locator(".sidebar").count())
      await window.getByTestId("sidebar-toggle").click();
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await askOutlined(harness, window);
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    await expect(panel.getByRole("button", { name: "2 scenarios", exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "1 scenario", exact: true })).toBeVisible();
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toHaveCount(0);
    await expectTexts(panel, detailTexts, false);
  } finally {
    await harness.close();
  }
});

test("the spec layout setting defaults to folded, switches to two panes and survives a restart", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("approval-spec-layout-setting");
  const launch = () =>
    launchDesktop(userDataDir, { initialWorkspaces: [workspacePath], testMode: "background" });

  const openLayoutSetting = async (window: Page) => {
    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    await surface.getByRole("button", { name: "Experimental features" }).click();
    return surface;
  };
  const pressed = (surface: ReturnType<Page["locator"]>, name: string) =>
    surface.getByRole("button", { name, exact: true });
  const backToThread = async (window: Page) => {
    await window.keyboard.press("Escape");
    await expect(window.getByTestId("settings-surface")).toBeHidden();
  };

  const firstRun = await launch();
  try {
    const window = await firstRun.firstWindow();
    await createNamedThread(window, "Asking thread");
    const surface = await openLayoutSetting(window);
    await expect(surface).toContainText("Spec layout in approval cards");
    await expect(pressed(surface, "Folded scenarios")).toHaveAttribute("aria-pressed", "true");
    await expect(pressed(surface, "Two panes")).toHaveAttribute("aria-pressed", "false");
    await backToThread(window);
    await askOutlined(firstRun, window);
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    await expect(panel.getByRole("button", { name: "2 scenarios" })).toBeVisible();
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toHaveCount(0);

    const again = await openLayoutSetting(window);
    await pressed(again, "Two panes").click();
    await expect(pressed(again, "Two panes")).toHaveAttribute("aria-pressed", "true");
    await backToThread(window);
    await window.getByTestId("question-record").getByRole("tab", { name: "Proposal" }).click();
    await window
      .getByTestId("question-record")
      .getByRole("tab", { name: /^Specs/ })
      .click();
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toBeVisible();
  } finally {
    await firstRun.close();
  }

  const secondRun = await launch();
  try {
    const window = await secondRun.firstWindow();
    const surface = await openLayoutSetting(window);
    await expect(pressed(surface, "Two panes")).toHaveAttribute("aria-pressed", "true");
    await backToThread(window);
    await createNamedThread(window, "Asking again");
    await askOutlined(secondRun, window);
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toBeVisible();
  } finally {
    await secondRun.close();
  }
});

test("toned badges get their own colors in both layouts", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread("outline");
  try {
    const setWindowSize = (width: number, height: number) =>
      harness.electronApp.evaluate(
        ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size[0]!, size[1]!),
        [width, height],
      );
    await setWindowSize(1480, 980);
    const sessionRef = await selectedSessionRef(window);
    await ask(harness, sessionRef, {
      kind: "confirm",
      requestId: "approve-toned",
      title: "Approve design: Toned",
      message: "The fallback summary",
      tabs: [
        {
          label: "Changes",
          markdown: "Changes markdown",
          outline: {
            detailNoun: { one: "scenario", other: "scenarios" },
            groups: [
              {
                title: "greeting",
                markdown: "",
                items: [
                  {
                    title: "Fresh",
                    badge: "Added",
                    badgeTone: "added",
                    markdown: "a",
                    details: [],
                  },
                  {
                    title: "Edited",
                    badge: "Changed",
                    badgeTone: "changed",
                    markdown: "b",
                    details: [
                      {
                        title: "Gone case",
                        badge: "Removed",
                        badgeTone: "removed",
                        markdown: "c",
                      },
                    ],
                  },
                  {
                    title: "Old",
                    badge: "Removed",
                    badgeTone: "removed",
                    markdown: "d",
                    details: [],
                  },
                  { title: "Plain", badge: "Modified", markdown: "e", details: [] },
                ],
              },
            ],
          },
        },
      ],
    });
    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    const colorOf = (badge: Locator) => badge.evaluate((el) => getComputedStyle(el).color);
    const badgesIn = async (scope: Locator) => {
      const colors: string[] = [];
      for (const text of ["Added", "Changed", "Removed", "Modified"]) {
        const badge = scope.locator(".tab-outline__badge", { hasText: text }).first();
        await expect(badge).toBeVisible();
        colors.push(await colorOf(badge));
      }
      expect(new Set(colors).size).toBe(4);
      return colors;
    };

    const list = panel.getByRole("listbox", { name: "Requirements" });
    await expect(list).toBeVisible();
    const paneColors = await badgesIn(list);
    await list.getByRole("option", { name: /Edited/ }).click();
    const paneDetail = panel
      .getByRole("region")
      .getByRole("heading", { level: 5, name: /Gone case/ })
      .locator(".tab-outline__badge", { hasText: "Removed" });
    await expect(paneDetail).toBeVisible();
    expect(await colorOf(paneDetail)).toBe(paneColors[2]);

    await setWindowSize(640, 980);
    if (await window.locator(".sidebar").count())
      await window.getByTestId("sidebar-toggle").click();
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await expect(list).toBeHidden();
    await waitForTimelineLayout(window);
    await panel.getByRole("button", { name: "Expand all" }).click();
    const foldedColors = await badgesIn(panel.getByRole("heading", { level: 4 }));
    const foldedDetail = panel
      .getByRole("heading", { level: 5, name: /Gone case/ })
      .locator(".tab-outline__badge", { hasText: "Removed" });
    await expect(foldedDetail).toBeVisible();
    expect(await colorOf(foldedDetail)).toBe(foldedColors[2]);
  } finally {
    await harness.close();
  }
});

test("two panes open a Changes tab on its reason and show its rows", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread("outline");
  try {
    const sessionRef = await selectedSessionRef(window);
    await ask(harness, sessionRef, {
      kind: "confirm",
      requestId: "approve-changes-panes",
      title: "Approve design change",
      message: "The fallback summary",
      tabs: [
        {
          label: "Changes",
          markdown: "Changes markdown",
          outline: {
            detailNoun: { one: "scenario", other: "scenarios" },
            groups: [
              { title: "Why it changes", markdown: "Review found a missing case", items: [] },
              {
                title: "greeting",
                markdown: "",
                items: [
                  {
                    title: "Hello",
                    badge: "Changed",
                    badgeTone: "changed",
                    change: { before: "It says hello.", after: "It says hi." },
                    markdown: "```diff\n-It says hello.\n+It says hi.\n```",
                    details: [],
                  },
                ],
              },
            ],
          },
        },
      ],
    });
    const card = window.getByTestId("question-record");
    const list = card.getByRole("listbox", { name: "Requirements" });
    const options = list.getByRole("option");
    await expect(options.nth(0)).toContainText("Why it changes");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    const region = card.getByRole("region");
    await expect(region).toContainText("Review found a missing case");

    await list.getByRole("option", { name: /Hello/ }).click();
    const rows = region.locator("[data-row]");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute("data-row", "changed");
    await expect(rows.first().locator("del")).toHaveText("hello.");
    await expect(rows.first().locator("ins")).toHaveText("hi.");
  } finally {
    await harness.close();
  }
});
