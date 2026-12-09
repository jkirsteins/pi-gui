import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
} from "../helpers/electron-app";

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
  await emitTestSessionEvent(harness, {
    type: "hostUiRequest",
    sessionRef,
    timestamp: new Date().toISOString(),
    request,
  });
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
  const card = window.locator("[data-question-card]");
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
    const panel = window.locator("[data-question-card]").getByRole("tabpanel");

    for (const title of ["greeting", "farewell"]) {
      await expect(panel.getByRole("heading", { level: 3, name: title })).toBeVisible();
    }
    for (const title of ["Hello", "Goodbye", "Wave"]) {
      await expect(panel.getByRole("heading", { level: 4, name: new RegExp(title) })).toBeVisible();
    }
    await expect(panel).toContainText("Modified");
    await expect(panel).toContainText("Removed");
    await expect(panel).toContainText("The system SHALL say hello.");
    const text = await panel.innerText();
    expect(text.indexOf("greeting")).toBeLessThan(text.indexOf("Greets people."));
    expect(text.indexOf("Greets people.")).toBeLessThan(text.indexOf("Hello"));
    await expect(panel.getByText("WHEN the user is known")).toBeHidden();

    const hello = panel.getByRole("button", { name: "2 scenarios" });
    await expect(hello).toHaveAttribute("aria-expanded", "false");
    await hello.click();
    await expect(hello).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByText("WHEN the user is known")).toBeVisible();
    await expect(panel.getByText("WHEN the user is unknown")).toBeVisible();
    await expect(panel.getByText("WHEN the user leaves")).toBeHidden();

    await hello.focus();
    await window.keyboard.press("Enter");
    await expect(hello).toHaveAttribute("aria-expanded", "false");
    await expect(panel.getByText("WHEN the user is known")).toBeHidden();

    await panel.getByRole("button", { name: "Expand all" }).click();
    await expect(panel.getByText("WHEN the user is known")).toBeVisible();
    await expect(panel.getByText("WHEN the user leaves")).toBeVisible();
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
    const panel = window.locator("[data-question-card]").getByRole("tabpanel");
    const list = panel.getByRole("listbox", { name: "Requirements" });
    await expect(list).toBeVisible();
    const options = list.getByRole("option");
    await expect(options).toHaveCount(3);
    await expect(options.nth(0)).toContainText("Hello");
    await expect(options.nth(0)).toContainText("2 scenarios");
    await expect(options.nth(1)).toContainText("1 scenario");
    await expect(list.getByRole("group", { name: "greeting" })).toBeVisible();
    await expect(list.getByRole("group", { name: "farewell" })).toBeVisible();

    const detail = panel.getByRole("region");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await expect(detail).toContainText("Greets people.");
    await expect(detail).toContainText("The system SHALL say hello.");
    await expect(detail).toContainText("Known user");
    await expect(detail).toContainText("WHEN the user is known");
    await expect(detail).toContainText("WHEN the user is unknown");

    await options.nth(2).click();
    await expect(detail).toContainText("Reason: no longer needed.");
    await expect(detail).not.toContainText("The system SHALL say hello.");

    await options.nth(2).press("ArrowUp");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(options.nth(1)).toBeFocused();
    await expect(detail).toContainText("The system SHALL say goodbye.");
  } finally {
    await harness.close();
  }
});

test("a narrow card shows folded scenarios even with two panes chosen", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithThread("outline");
  try {
    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setSize(640, 800),
    );
    // In a window this narrow the sidebar is a drawer over the card; close it.
    if (await window.locator(".sidebar").count())
      await window.getByTestId("sidebar-toggle").click();
    await expect(window.locator(".sidebar")).toHaveCount(0);
    await askOutlined(harness, window);
    const panel = window.locator("[data-question-card]").getByRole("tabpanel");
    await expect(panel.getByRole("button", { name: "2 scenarios" })).toBeVisible();
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toHaveCount(0);
    await expect(panel.getByText("WHEN the user is known")).toBeHidden();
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
    const panel = window.locator("[data-question-card]").getByRole("tabpanel");
    await expect(panel.getByRole("button", { name: "2 scenarios" })).toBeVisible();
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toHaveCount(0);

    const again = await openLayoutSetting(window);
    await pressed(again, "Two panes").click();
    await expect(pressed(again, "Two panes")).toHaveAttribute("aria-pressed", "true");
    await backToThread(window);
    await window.locator("[data-question-card]").getByRole("tab", { name: "Proposal" }).click();
    await window
      .locator("[data-question-card]")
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
    const panel = window.locator("[data-question-card]").getByRole("tabpanel");
    await expect(panel.getByRole("listbox", { name: "Requirements" })).toBeVisible();
  } finally {
    await secondRun.close();
  }
});
