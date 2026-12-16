import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard, askWithRecord } from "../helpers/question-cards";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;
type HostUiRequest = Extract<SessionDriverEvent, { type: "hostUiRequest" }>["request"];

const WIDTH = 1000;
const HEIGHT = 600;

async function setWindowSize(harness: Harness, window: Page): Promise<void> {
  await harness.electronApp.evaluate(
    ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size.width, size.height),
    { width: WIDTH, height: HEIGHT },
  );
  await expect.poll(() => window.evaluate(() => globalThis.window.innerHeight)).toBe(HEIGHT);
}

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function pendingDialogCount(window: Page, sessionRef: SessionRef): Promise<number> {
  const state = await getDesktopState(window);
  const key = `${sessionRef.workspaceId}:${sessionRef.sessionId}`;
  return state.sessionExtensionUiBySession[key]?.pendingDialogs.length ?? 0;
}

async function setup(name: string, request: HostUiRequest, withRecord = false) {
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace(name)],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Asking thread");
  await setWindowSize(harness, window);
  const sessionRef = await selectedSessionRef(window);
  if (withRecord) {
    await askWithRecord(harness, sessionRef, request);
  } else {
    await emitTestSessionEvent(harness, {
      type: "hostUiRequest",
      sessionRef,
      timestamp: new Date().toISOString(),
      request,
    });
  }
  return { harness, window, sessionRef };
}

async function expectInsideWindow(window: Page, locator: ReturnType<Page["locator"]>) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const innerHeight = await window.evaluate(() => globalThis.window.innerHeight);
  if (!box) throw new Error("Expected a bounding box");
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(innerHeight);
  const innerWidth = await window.evaluate(() => globalThis.window.innerWidth);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(innerWidth);
  const topmost = await locator.evaluate((el, b) => {
    const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return !!hit && (el === hit || el.contains(hit));
  }, box);
  expect(topmost, "the element is covered at its centre point").toBe(true);
}

async function expectCardSmall(card: ReturnType<Page["locator"]>) {
  const box = await card.boundingBox();
  if (!box) throw new Error("Expected a bounding box");
  expect(box.height).toBeLessThanOrEqual(240);
}

async function wheelToEnd(window: Page, scroller: ReturnType<Page["locator"]>) {
  await scroller.hover();
  await expect
    .poll(
      async () => {
        await window.mouse.wheel(0, 2000);
        return scroller.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
}

test("a very long confirmation keeps its buttons and the message box on screen", async () => {
  test.setTimeout(60_000);
  const message = Array.from({ length: 150 }, (_, i) => `Line ${i + 1} of the plan`).join("\n\n");
  const { harness, window, sessionRef } = await setup(
    "long-dialogs-confirm",
    {
      kind: "confirm",
      requestId: "long-confirm",
      title: "Approve the long plan",
      message,
    },
    true,
  );
  try {
    const card = window.locator("[data-question-card]");
    await expectInsideWindow(window, card.getByRole("checkbox", { name: "Confirm", exact: true }));
    await expectInsideWindow(window, window.getByTestId("composer"));
    await expectInsideWindow(window, window.getByTestId("send"));
    await expectInsideWindow(window, card.getByTestId("extension-dialog-cancel"));
    await expectInsideWindow(window, card.getByTestId("question-card-show"));
    await expectCardSmall(card);
    await expect(card).not.toContainText("Line 1 of the plan");

    const pane = window.getByTestId("timeline-pane");
    const record = window.getByTestId("question-record");
    await wheelToEnd(window, pane);
    await expect(record.getByText("Line 150 of the plan")).toBeInViewport();
    await expectInsideWindow(window, window.getByTestId("send"));

    await card.getByTestId("question-card-show").click();
    await expect(record.getByTestId("question-record-heading")).toBeInViewport();

    await answerCard(window, "Confirm", undefined, card);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("a long unbroken question heading keeps Show in transcript in the window", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await setup(
    "long-dialogs-heading",
    {
      kind: "confirm",
      requestId: "long-heading",
      title: `Approve ${"LongIdentifier".repeat(16)}?`,
      message: "Summary",
    },
    true,
  );
  try {
    const card = window.locator("[data-question-card]");
    await expectInsideWindow(window, card.getByTestId("question-card-show"));
    await expectInsideWindow(window, card.getByRole("checkbox", { name: "Confirm", exact: true }));
    await expectInsideWindow(window, card.getByTestId("extension-dialog-cancel"));
    await card.getByTestId("question-card-show").click();
    await expect(
      window.getByTestId("question-record").getByTestId("question-record-heading"),
    ).toBeInViewport();
  } finally {
    await harness.close();
  }
});

const approvalLorem =
  "The approval card keeps its Confirm checkbox, its Send and Cancel buttons and the message box inside the window.";

function approvalOutline() {
  const scenario = (r: number, n: number) => ({
    title: `Scenario ${r}.${n}: the card stays usable when requirement ${r} is long`,
    markdown: [
      `- **WHEN** the user opens the approval card for requirement ${r} in a 1000x600 window`,
      `- **THEN** ${approvalLorem}`,
    ].join("\n"),
  });
  return {
    detailNoun: { one: "scenario", other: "scenarios" },
    groups: [0, 1].map((g) => ({
      title: g === 0 ? "approval-card" : "lifecycle-plugin",
      markdown: "",
      items: Array.from({ length: 5 }, (_, i) => {
        const r = g * 5 + i + 1;
        return {
          title: `Requirement ${r}: the card shows part ${r} of the design`,
          markdown: `The system SHALL show part ${r} of the design. ${approvalLorem}`,
          details: [scenario(r, 1), scenario(r, 2)],
        };
      }),
    })),
  };
}

const design = Array.from({ length: 300 }, (_, i) => `Design line ${i + 1}`).join("\n\n");

function approvalExtensionSource(): string {
  const tabs = [
    { label: "Proposal", markdown: "Short proposal" },
    { label: "Specs (20 scenarios)", markdown: "Specs markdown", outline: approvalOutline() },
    { label: "Design", markdown: design },
  ];
  return `
export default function approvalExtension(pi) {
  pi.registerCommand("approve-design", {
    description: "Ask to approve a long design",
    handler: async (_args, ctx) => {
      const confirmed = await ctx.ui.confirm("Approve design: long approval", "Summary", { tabs: ${JSON.stringify(tabs)} });
      ctx.ui.notify("Approval answered " + confirmed, "info");
    },
  });
}
`;
}

test("a design approval card keeps Confirm, Send, Cancel and the message box on screen", async () => {
  test.setTimeout(90_000);
  const workspacePath = await makeWorkspace("long-dialogs-approval");
  await writeProjectExtension(workspacePath, "approve-design.ts", approvalExtensionSource());
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    await window.evaluate(() =>
      globalThis.localStorage.setItem("pi-gui:approval-spec-layout", "folded"),
    );
    await setWindowSize(harness, window);
    const sessionRef = await selectedSessionRef(window);
    const composer = window.getByTestId("composer");
    await composer.fill("/approve-design ");
    await composer.press("Enter");

    const card = window.locator("[data-question-card]");
    await expect(card).toBeVisible();
    const record = window.getByTestId("question-record");
    const pane = window.getByTestId("timeline-pane");
    const expectControlsOnScreen = async () => {
      await expectCardSmall(card);
      await expect(card.getByRole("tab")).toHaveCount(0);
      await expectInsideWindow(
        window,
        card.getByRole("checkbox", { name: "Confirm", exact: true }),
      );
      await expectInsideWindow(window, window.getByTestId("composer"));
      await expectInsideWindow(window, window.getByTestId("send"));
      await expectInsideWindow(window, card.getByTestId("extension-dialog-cancel"));
    };

    await record.getByRole("tab", { name: "Specs (20 scenarios)" }).click();
    await expectControlsOnScreen();

    await record.getByRole("button", { name: "Expand all" }).click();
    await expectControlsOnScreen();
    await wheelToEnd(window, pane);
    await expect(record.getByText("Scenario 10.2:", { exact: false })).toBeInViewport();

    await record.getByRole("tab", { name: "Design" }).click();
    await expectControlsOnScreen();
    await wheelToEnd(window, pane);
    await expect(record.getByText("Design line 300", { exact: true })).toBeInViewport();

    await answerCard(window, "Confirm", undefined, card);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
    await expect(window.getByTestId("extension-notices")).toContainText("Approval answered true");
  } finally {
    await harness.close();
  }
});

test("a choice with many options keeps Dismiss and the message box on screen", async () => {
  test.setTimeout(60_000);
  const options = Array.from({ length: 80 }, (_, i) => `Option ${i + 1}`);
  const { harness, window, sessionRef } = await setup("long-dialogs-select", {
    kind: "select",
    requestId: "many-options",
    title: "Pick one",
    options,
  });
  try {
    const card = window.locator("[data-question-card]");
    await expectInsideWindow(window, card.getByTestId("extension-dialog-cancel"));
    await expectInsideWindow(window, window.getByTestId("composer"));

    const last = card.getByRole("checkbox", { name: "Option 80", exact: true });
    await last.scrollIntoViewIfNeeded();
    await expectInsideWindow(window, card.getByTestId("extension-dialog-cancel"));
    await expectInsideWindow(window, window.getByTestId("composer"));
    await expectInsideWindow(window, window.getByTestId("send"));
    await expectInsideWindow(window, last);
    await answerCard(window, "Option 80", undefined, card);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("a long choice with a long note keeps its controls and the message box on screen", async () => {
  test.setTimeout(60_000);
  const context = Array.from({ length: 150 }, (_, i) => `Line ${i + 1} of the plan`).join("\n\n");
  const { harness, window } = await setup("long-dialogs-note", {
    kind: "select",
    requestId: "long-note",
    title: `Choose\n\n${context}`,
    options: Array.from({ length: 80 }, (_, i) => `Option ${i + 1}`),
  });
  try {
    const card = window.locator("[data-question-card]");
    const note = window.getByTestId("composer");
    await note.fill(Array.from({ length: 10 }, (_, i) => `Note ${i + 1}`).join("\n"));
    await expectInsideWindow(window, note);
    await expectInsideWindow(window, window.getByTestId("send"));
    await expectInsideWindow(window, card.getByTestId("extension-dialog-cancel"));
    await expectInsideWindow(window, window.getByTestId("composer"));
  } finally {
    await harness.close();
  }
});

const promptExtensionSource = String.raw`
export default function longPromptExtension(pi) {
  pi.registerCommand("long-input", {
    description: "Ask for a line of text with a very long title",
    handler: async (_args, ctx) => {
      const value = await ctx.ui.input("Paste the URL ".repeat(400), "type here");
      ctx.ui.notify(value ? "Input " + value : "Input cancelled", "info");
    },
  });

  pi.registerCommand("long-editor", {
    description: "Edit text with a very long title and a long value",
    handler: async (_args, ctx) => {
      const initial = Array.from({ length: 500 }, (_, i) => "row " + (i + 1)).join("\n");
      const value = await ctx.ui.editor("Edit the notes ".repeat(400), initial);
      const lines = (value ?? "").split("\n");
      ctx.ui.notify(
        value === initial
          ? "Editor same " + lines.length + " " + lines[0] + " " + lines[lines.length - 1]
          : "Editor different " + lines.length,
        "info",
      );
    },
  });
}
`;

async function launchWithPromptExtension(name: string) {
  const workspacePath = await makeWorkspace(name);
  await writeProjectExtension(workspacePath, "long-prompts.ts", promptExtensionSource);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await createNamedThread(window, "Prompt thread");
  await setWindowSize(harness, window);
  return { harness, window };
}

test("a text prompt with a very long title keeps its buttons on screen", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithPromptExtension("long-dialogs-input");
  try {
    const composer = window.getByTestId("composer");
    await composer.fill("/long-input ");
    await composer.press("Enter");
    const dialog = window.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Paste the URL Paste the URL");
    const box = await dialog.boundingBox();
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(HEIGHT);
    await expectInsideWindow(window, dialog.getByTestId("extension-dialog-cancel"));
    await expectInsideWindow(window, dialog.getByTestId("extension-dialog-submit"));

    await dialog.getByRole("textbox").fill("https://example.com/typed");
    await dialog.getByTestId("extension-dialog-submit").click();
    await expect(dialog).toHaveCount(0);
    await expect(window.getByTestId("extension-notices")).toContainText(
      "Input https://example.com/typed",
    );
  } finally {
    await harness.close();
  }
});

test("an editor prompt with a very long title and value keeps its buttons on screen", async () => {
  test.setTimeout(60_000);
  const { harness, window } = await launchWithPromptExtension("long-dialogs-editor");
  try {
    const composer = window.getByTestId("composer");
    await composer.fill("/long-editor ");
    await composer.press("Enter");
    const dialog = window.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Edit the notes Edit the notes");
    const box = await dialog.boundingBox();
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(HEIGHT);
    await expectInsideWindow(window, dialog.getByTestId("extension-dialog-cancel"));
    await expectInsideWindow(window, dialog.getByTestId("extension-dialog-submit"));

    await dialog.getByTestId("extension-dialog-submit").click();
    await expect(dialog).toHaveCount(0);
    await expect(window.getByTestId("extension-notices")).toContainText(
      "Editor same 500 row 1 row 500",
    );
  } finally {
    await harness.close();
  }
});
