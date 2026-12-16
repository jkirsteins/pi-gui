import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionDriverEvent, SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  selectSession,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard, askWithRecord } from "../helpers/question-cards";

type Harness = Awaited<ReturnType<typeof launchDesktop>>;

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function pendingDialogCount(window: Page, sessionRef: SessionRef): Promise<number> {
  const state = await getDesktopState(window);
  const key = `${sessionRef.workspaceId}:${sessionRef.sessionId}`;
  return state.sessionExtensionUiBySession[key]?.pendingDialogs.length ?? 0;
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

async function markRunning(harness: Harness, window: Page, sessionRef: SessionRef): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === sessionRef.workspaceId);
  const session = workspace?.sessions.find((entry) => entry.id === sessionRef.sessionId);
  if (!workspace || !session) throw new Error("Expected the session to exist");
  const timestamp = new Date().toISOString();
  await emitTestSessionEvent(harness, {
    type: "sessionUpdated",
    sessionRef,
    timestamp,
    runId: "question-cards-run",
    snapshot: {
      ref: sessionRef,
      workspace: {
        workspaceId: workspace.id,
        path: workspace.path,
        displayName: workspace.name,
      },
      title: session.title,
      status: "running",
      updatedAt: timestamp,
      preview: "Working",
      runningRunId: "question-cards-run",
      queuedMessages: [],
    },
  });
}

function sidebarRow(window: Page, title: string) {
  return window.locator("[data-sidebar-indicator]").filter({ hasText: title });
}

test("a question is a card above the composer and leaves the thread usable", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-card")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);

    await askWithRecord(harness, sessionRef, {
      kind: "confirm",
      requestId: "approve-design",
      title: "Approve design: Default to worktree",
      message:
        "## What changes\n\nNew threads start in a worktree.\n\n- Scenario: default is worktree",
    });

    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Approve design: Default to worktree");
    await expect(card).not.toContainText("What changes");
    await expect(card).not.toContainText("Scenario: default is worktree");
    const record = window.getByTestId("question-record");
    await expect(record).toHaveCount(1);
    await expect(record.getByTestId("question-record-heading")).toHaveText(
      "Approve design: Default to worktree",
    );
    const recordBody = record.getByTestId("question-record-body");
    await expect(recordBody.getByRole("heading", { name: "What changes" })).toBeVisible();
    await expect(recordBody.getByRole("listitem")).toContainText("Scenario: default is worktree");
    await expect(window.locator(".extension-dialog-backdrop")).toHaveCount(0);
    await expect(window.getByRole("dialog")).toHaveCount(0);

    // The card sits in the composer footer and does not take the keyboard.
    await expect(window.locator("footer.composer [data-question-card]")).toHaveCount(1);
    const composer = window.getByTestId("composer");
    await composer.click();
    await window.keyboard.type("still typing");
    await expect(composer).toHaveValue("still typing");
    await expect(card).toBeVisible();

    await answerCard(window, "Confirm", undefined, card);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
    await expect(composer).toHaveValue("still typing");
  } finally {
    await harness.close();
  }
});

test("a confirmation with tabs opens on the first tab and switches between them", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-tabs")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);

    await askWithRecord(harness, sessionRef, {
      kind: "confirm",
      requestId: "approve-tabs",
      title: "Approve design: Tabs",
      message: "The fallback summary",
      tabs: [
        { label: "Proposal", markdown: "Proposal text about worktrees" },
        { label: "Specs (2 scenarios)", markdown: "Specs text with scenarios" },
        { label: "Design", markdown: "Design text with decisions" },
      ],
    });

    const card = window.locator("[data-question-card]");
    const record = window.getByTestId("question-record");
    const tabs = record.getByRole("tab");
    await expect(tabs).toHaveText(["Proposal", "Specs (2 scenarios)", "Design"]);
    await expect(card.getByRole("tab")).toHaveCount(0);
    await expect(record.getByRole("tab", { name: "Proposal" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const panel = record.getByRole("tabpanel");
    await expect(panel).toContainText("Proposal text about worktrees");
    await expect(card).not.toContainText("The fallback summary");
    await expect(record).not.toContainText("The fallback summary");

    await record.getByRole("tab", { name: "Design" }).click();
    await expect(panel).toContainText("Design text with decisions");
    await expect(record).not.toContainText("Proposal text about worktrees");

    await window.keyboard.press("ArrowLeft");
    await expect(record.getByRole("tab", { name: "Specs (2 scenarios)" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(panel).toContainText("Specs text with scenarios");

    await answerCard(window, "Confirm", undefined, card);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("tab markdown is formatted, with headings sized for the record", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-markdown")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);

    await askWithRecord(harness, sessionRef, {
      kind: "confirm",
      requestId: "approve-markdown",
      title: "Approve design: Markdown",
      message: "The fallback summary",
      tabs: [
        {
          label: "Specs (1 scenario)",
          markdown: [
            "# design-gate",
            "## ADDED Requirements",
            "### Requirement: Tabs",
            "#### Scenario: Switching tabs",
            "- **WHEN** the card opens",
            "- **THEN** the first tab is selected",
            "- **Verified by:** `pnpm test tabs`",
          ].join("\n\n"),
        },
      ],
    });

    const panel = window.getByTestId("question-record").getByRole("tabpanel");
    for (const [level, name] of [
      [1, "design-gate"],
      [2, "ADDED Requirements"],
      [3, "Requirement: Tabs"],
      [4, "Scenario: Switching tabs"],
    ] as const) {
      await expect(panel.getByRole("heading", { level, name })).toBeVisible();
    }
    await expect(panel.getByRole("listitem")).toHaveCount(3);
    await expect(panel.locator("strong").first()).toHaveText("WHEN");
    await expect(panel.locator("code")).toHaveText("pnpm test tabs");

    const text = await panel.innerText();
    expect(text).not.toContain("#");
    expect(text).not.toContain("**");
    expect(text).not.toContain("`");

    const sizes = await panel.evaluate((element) => {
      const px = (el: Element) => Number.parseFloat(getComputedStyle(el).fontSize);
      return {
        text: px(element.querySelector("li") ?? element),
        headings: [...element.querySelectorAll("h1, h2, h3, h4")].map(px),
      };
    });
    expect(sizes.headings).toHaveLength(4);
    for (const size of sizes.headings) {
      expect(size).toBeGreaterThanOrEqual(sizes.text);
      expect(size).toBeLessThanOrEqual(18);
    }
  } finally {
    await harness.close();
  }
});

test("a question's context under its first line renders as markdown in its record", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-context")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    const tradeoffs = Array.from(
      { length: 40 },
      (_, index) => `- Tradeoff ${index + 1}: costs time, saves rework.`,
    ).join("\n");

    await askWithRecord(harness, sessionRef, {
      kind: "select",
      requestId: "pick-task",
      title: `Which task should this thread pick up?\n\n## What I found\n\n| Task | What it is |\n| --- | --- |\n| TASK-88 | Warn about unpushed work |\n\n${tradeoffs}`,
      options: ["TASK-88 (recommended)", "TASK-125"],
    });

    const card = window.locator("[data-question-card]");
    await expect(card.locator(".question-card__title")).toHaveText(
      "Which task should this thread pick up?",
    );
    await expect(card).not.toContainText("What I found");
    await expect(card).not.toContainText("Tradeoff 1:");
    const record = window.getByTestId("question-record");
    await expect(record.getByTestId("question-record-heading")).toHaveText(
      "Which task should this thread pick up?",
    );
    const body = record.getByTestId("question-record-body");
    await expect(body.getByRole("heading", { name: "What I found" })).toBeVisible();
    await expect(body.getByRole("cell", { name: "Warn about unpushed work" })).toBeVisible();
    await expect(body.getByRole("listitem")).toHaveCount(40);
    await expect(card.getByRole("checkbox", { name: "TASK-125", exact: true })).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("a question survives switching threads and marks its thread as waiting", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-switch")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Other thread");
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);

    await ask(harness, sessionRef, {
      kind: "select",
      requestId: "which-way",
      title: "Which way should this go?",
      options: ["Lazy picker", "Add everything"],
    });
    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Which way should this go?");
    await expect(sidebarRow(window, "Asking thread")).toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );

    await selectSession(window, "Other thread");
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(1);
    await expect(sidebarRow(window, "Asking thread")).toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );
    await expect(sidebarRow(window, "Other thread")).not.toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );

    await selectSession(window, "Asking thread");
    await expect(card).toContainText("Which way should this go?");
    await answerCard(window, "Lazy picker", undefined, card);
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
    await expect(sidebarRow(window, "Asking thread")).not.toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );
  } finally {
    await harness.close();
  }
});

test("a text prompt is still a modal", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-modal")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Prompting thread");
    const sessionRef = await selectedSessionRef(window);

    await ask(harness, sessionRef, {
      kind: "input",
      requestId: "paste-url",
      title: "Paste the redirect URL",
    });
    await expect(window.getByRole("dialog", { name: "Paste the redirect URL" })).toBeVisible();
    await expect(window.locator("[data-question-card]")).toHaveCount(0);

    await window.getByTestId("extension-dialog-cancel").click();
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("typing a reply while a question is open closes it and steers the running turn", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-reply")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    await markRunning(harness, window, sessionRef);
    await ask(harness, sessionRef, {
      kind: "select",
      requestId: "which-way",
      title: "Which way should this go?",
      options: ["Lazy picker", "Add everything"],
    });
    const card = window.locator("[data-question-card]");
    await expect(card).toBeVisible();

    const composer = window.getByTestId("composer");
    await composer.click();
    await window.keyboard.type("Neither: only list repos I opened this month");
    await window.keyboard.press("Enter");

    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
    // A steer is shown in the thread at once; a follow-up would wait as a queued card.
    await expect(window.getByTestId("transcript")).toContainText(
      "Neither: only list repos I opened this month",
    );
    await expect(window.getByTestId("queued-composer-message")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("stopping a run closes its open question", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-stop")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    await markRunning(harness, window, sessionRef);
    await ask(harness, sessionRef, {
      kind: "select",
      requestId: "which-way",
      title: "Which way should this go?",
      options: ["Lazy picker", "Add everything"],
    });
    const card = window.locator("[data-question-card]");
    await expect(card).toBeVisible();

    await window.getByRole("button", { name: "Stop run" }).click();
    await expect(card).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("a confirmation without a message still draws, and the reply hint shows only while running", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-bare")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    await ask(harness, sessionRef, {
      kind: "confirm",
      requestId: "bare",
      title: "Proceed?",
    } as never);
    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Proceed?");
    await expect(card).not.toContainText("or type a reply below");

    await markRunning(harness, window, sessionRef);
    await expect(card).toContainText("or type a reply below");
  } finally {
    await harness.close();
  }
});

test("archiving a thread closes its open questions", async () => {
  test.setTimeout(60_000);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [await makeWorkspace("question-cards-archive")],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    await ask(harness, sessionRef, {
      kind: "select",
      requestId: "which-way",
      title: "Which way should this go?",
      options: ["Lazy picker", "Add everything"],
    });
    const card = window.locator("[data-question-card]");
    await expect(card).toBeVisible();
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(1);

    const row = window.locator(".session-list > .session-row", { hasText: "Asking thread" });
    await row.click({ button: "right" });
    await row.getByRole("menu").getByRole("button", { name: "Archive thread" }).click();
    await expect(row).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window, sessionRef)).toBe(0);

    await window.locator(".archived-thread-group__toggle").click();
    const archivedRow = window.locator(".session-list--archived .session-row", {
      hasText: "Asking thread",
    });
    await archivedRow.hover();
    await archivedRow.getByLabel("Restore Asking thread").click();
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(window.locator(".chat-header__title")).toHaveText("Asking thread");
    await expect(card).toHaveCount(0);
    expect(await pendingDialogCount(window, sessionRef)).toBe(0);
  } finally {
    await harness.close();
  }
});

test("typed text in a text prompt survives an update of the same thread", async () => {
  test.setTimeout(90_000);
  const logPath = join(
    tmpdir(),
    `ask-two-${Date.now()}-${Math.random().toString(36).slice(2)}.log`,
  );
  const source = `
import { appendFileSync } from "node:fs";
export default function askTwo(pi) {
  pi.registerCommand("ask-two", {
    description: "Ask two questions",
    handler: async (_args, ctx) => {
      const [region, zone] = await Promise.all([ctx.ui.input("Which region?"), ctx.ui.input("Which zone?")]);
      appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ region, zone }) + "\\n");
    },
  });
}
`;
  const workspacePath = await makeWorkspace("question-cards-two-prompts");
  await writeProjectExtension(workspacePath, "ask-two.ts", source);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    const sessionRef = await selectedSessionRef(window);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const key = `${sessionRef.workspaceId}:${sessionRef.sessionId}`;
        return state.sessionCommandsBySession[key]?.some((command) => command.name === "ask-two");
      })
      .toBe(true);
    const composer = window.getByTestId("composer");
    await composer.fill("/ask-two ");
    await composer.press("Enter");

    const region = window.getByRole("dialog", { name: "Which region?" });
    await expect(region).toBeVisible();
    await region.getByRole("textbox").fill("eu");

    // A state update of the same thread hands over new, equal dialog objects.
    await emitTestSessionEvent(harness, {
      type: "hostUiRequest",
      sessionRef,
      timestamp: new Date().toISOString(),
      request: { kind: "status", requestId: "barrier", key: "barrier", text: "Barrier 1" },
    });
    await expect(window.getByTestId("extension-dock-summary")).toContainText("Barrier 1");
    await expect(region.getByRole("textbox")).toHaveValue("eu");
    await window.getByTestId("extension-dialog-submit").click();

    const zone = window.getByRole("dialog", { name: "Which zone?" });
    await expect(zone).toBeVisible();
    await expect(zone.getByRole("textbox")).toHaveValue("");
    await zone.getByRole("textbox").fill("z1");
    await window.getByTestId("extension-dialog-submit").click();

    await expect
      .poll(() => {
        try {
          return readFileSync(logPath, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line) as unknown);
        } catch {
          return [];
        }
      })
      .toEqual([{ region: "eu", zone: "z1" }]);
  } finally {
    await harness.close();
  }
});
