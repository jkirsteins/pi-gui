import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  selectSession,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const ICONS = readFileSync(join(__dirname, "../../src/ui/icons.tsx"), "utf8");
const iconPath = (name: string) =>
  new RegExp(`export function ${name}\\([\\s\\S]*?\\sd="([^"]+)"`).exec(ICONS)![1];
const ICON_PATH = {
  thread: iconPath("ChatIcon"),
  decision: iconPath("CheckIcon"),
  question: iconPath("PencilIcon"),
  system: iconPath("BellIcon"),
};

interface Call {
  readonly name: string;
  readonly input: Record<string, unknown>;
  readonly details?: Record<string, unknown>;
  readonly result?: string;
  readonly isError?: boolean;
}

type Entry =
  | { readonly call: Call }
  | { readonly note: string; readonly text: string; readonly details?: unknown }
  | { readonly data: string; readonly value: unknown };

interface Manager {
  appendMessage(message: unknown): string;
  appendCustomMessageEntry(
    customType: string,
    content: string,
    display: boolean,
    details?: unknown,
  ): string;
  appendCustomEntry(customType: string, data: unknown): string;
  appendSessionInfo(name: string): string;
}

const zeroCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

/** Launches the app on one saved thread that holds `entries`, and selects it. */
async function openSavedThread(title: string, entries: readonly Entry[]) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("event-boxes");
  await mkdir(agentDir, { recursive: true });
  await seedAgentDir(agentDir, { withOpenAiAuth: false });

  const { SessionManager } = (await import("@earendil-works/pi-coding-agent")) as unknown as {
    SessionManager: { create(cwd: string): Manager };
  };
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  try {
    const manager = SessionManager.create(workspacePath);
    let timestamp = Date.now() - 60_000;
    const next = () => (timestamp += 100);
    const assistant = (content: unknown) =>
      manager.appendMessage({
        role: "assistant",
        content,
        timestamp: next(),
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: zeroCost,
        },
      });
    manager.appendMessage({ role: "user", content: "Show the events.", timestamp: next() });
    assistant([{ type: "text", text: "Here they are." }]);
    for (const [index, entry] of entries.entries()) {
      if ("note" in entry) {
        manager.appendCustomMessageEntry(entry.note, entry.text, true, entry.details);
      } else if ("data" in entry) {
        manager.appendCustomEntry(entry.data, entry.value);
      } else {
        const { name, input, details = {}, result = "Done", isError = false } = entry.call;
        const id = `call-${index}`;
        assistant([{ type: "toolCall", id, name, arguments: input }]);
        manager.appendMessage({
          role: "toolResult",
          toolCallId: id,
          toolName: name,
          content: [{ type: "text", text: result }],
          details,
          isError,
          timestamp: next(),
        });
      }
    }
    manager.appendSessionInfo(title);
  } finally {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  }

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await window.setViewportSize({ width: 1280, height: 1100 });
  await waitForWorkspaceByPath(window, workspacePath);
  await selectSession(window, title);
  return { harness, window };
}

const boxes = (window: Page) => window.getByTestId("transcript").locator("[data-event-kind]");

const headerBackground = (window: Page, kind: string) =>
  boxes(window)
    .and(window.locator(`[data-event-kind="${kind}"]`))
    .first()
    .evaluate((element) => getComputedStyle(element).backgroundColor);

const NOTE_TYPES: readonly (readonly [string, string])[] = [
  ["lifecycle", "Task note"],
  ["lifecycle-model-fallback", "Task note"],
  ["lifecycle-model-switch", "Task note"],
  ["merge-queued", "Merge note"],
  ["merge-not-yet", "Merge note"],
  ["merge-queue-left", "Merge note"],
  ["pi-gui-thread-stopped", "Thread note"],
  ["pi-gui:pause-cut", "Thread note"],
  ["pi-gui:pause-resumed", "Thread note"],
  ["pi-gui:disk-resumed", "Thread note"],
  ["pi-gui:runtime-interrupted", "Thread note"],
];

test("every event is a collapsed box of its kind", async () => {
  test.setTimeout(180_000);
  const askedAt = new Date().toISOString();
  const { harness, window } = await openSavedThread("Event boxes", [
    {
      note: "pi-gui.thread-message",
      text: "Thread message body",
      details: {
        id: "m1",
        kind: "message",
        senderWorkspaceId: "other",
        senderSessionId: "other",
        project: "Sender",
        title: "Parser",
      },
    },
    {
      note: "pi-gui.decision",
      text: "Decision",
      details: {
        type: "understanding",
        label: "Intent and scope",
        decidedBy: "lead",
        what: "Disk",
        why: "The spec names disk.",
        cost: "None.",
        impact: "Data survives.",
      },
    },
    { note: "workflow-answer", text: "Answered a question\nAnswer: eu" },
    {
      data: "pi-gui.question",
      value: {
        requestId: "q1",
        question: { kind: "select", title: "Pick a color", options: ["Red", "Blue"] },
      },
    },
    {
      data: "pi-gui.question",
      value: { requestId: "q1", outcome: { type: "picked", option: "Blue", at: askedAt } },
    },
    ...NOTE_TYPES.map(([note]) => ({ note, text: `Note of ${note}` })),
    {
      call: {
        name: "send_message_to_thread",
        input: { thread_id: "t1", message: "First sent line\nSecond sent line" },
      },
    },
    { call: { name: "create_child_thread", input: { prompt: "Child prompt" } } },
    { call: { name: "start_thread", input: { title: "New work", prompt: "Do it" } } },
    { call: { name: "answer_subtask_question", input: { question_id: "q9", answer: "Postgres" } } },
    { call: { name: "amend_contract", input: { reason: "Scope grew" } } },
    { call: { name: "update_epic_plan", input: { drop: ["TASK-1.6"] } } },
    { call: { name: "set_stage", input: { stage: "build" } } },
    { note: "my-extension", text: "Extension first\n\nExtension second" },
    { call: { name: "read", input: { path: "README.md" } } },
  ]);
  try {
    await expect(boxes(window)).toHaveCount(22);
    const found = await boxes(window).evaluateAll((elements) =>
      elements.map((element) => ({
        kind: element.getAttribute("data-event-kind"),
        label: element.querySelector(".event-box__label")?.textContent,
        preview: element.querySelector(".event-box__preview")?.textContent?.trim() ?? "",
        icon: element.querySelector(".event-box__icon svg path")?.getAttribute("d") ?? null,
        expanded: element.querySelector("button")?.getAttribute("aria-expanded"),
      })),
    );
    expect(found.map(({ kind, label }) => [kind, label])).toEqual([
      ["thread", "From thread Parser"],
      ["decision", "Decided by the lead"],
      ["decision", "Workflow answer"],
      ["question", "Question"],
      ...NOTE_TYPES.map(([, label]) => ["system", label]),
      ["thread", "Message to thread"],
      ["thread", "New sub-thread"],
      ["thread", "New thread"],
      ["decision", "Answer"],
      ["decision", "Contract change"],
      ["decision", "Plan change"],
      ["system", "Stage change"],
    ]);
    for (const box of found) {
      expect(box, box.label ?? "").toMatchObject({
        icon: ICON_PATH[box.kind as keyof typeof ICON_PATH],
        expanded: "false",
      });
      expect(box.preview, box.label ?? "").not.toBe("");
    }

    const sent = window.locator('[data-tool-name="send_message_to_thread"]');
    await expect(sent.locator(".event-box__preview")).toHaveText("First sent line");
    await expect(sent).not.toContainText("Second sent line");
    await sent.getByTestId("event-box-toggle").click();
    await expect(sent).toContainText("Second sent line");
    await sent.getByTestId("event-box-toggle").click();
    await expect(sent).not.toContainText("Second sent line");

    const other = window.getByTestId("timeline-custom-message");
    const extension = other.filter({ hasText: "Extension first" });
    await expect(extension).toContainText("Extension second");
    await expect(extension).not.toHaveAttribute("data-event-kind");
    await expect(window.locator(".timeline-tool")).toHaveCount(1);
    await expect(window.locator("[data-event-kind] .timeline-tool")).toHaveCount(0);
    await expect(window.locator("[data-event-kind]").filter({ has: extension })).toHaveCount(0);

    for (const mode of ["light", "dark"] as const) {
      await window.evaluate((value) => globalThis.window.piApp?.setThemeMode(value), mode);
      await expect(window.locator("html.dark")).toHaveCount(mode === "dark" ? 1 : 0);
      const colors = await Promise.all(
        ["thread", "decision", "question", "system"].map((kind) => headerBackground(window, kind)),
      );
      expect(new Set(colors).size, `${mode} ${colors.join(" ")}`).toBe(4);
    }
  } finally {
    await harness.close();
  }
});

test("a failed call shows its reason while collapsed", async () => {
  test.setTimeout(180_000);
  const gate = Array.from({ length: 10 }, (_, index) => `Gate line ${index + 1}`).join("\n");
  const { harness, window } = await openSavedThread("Failed calls", [
    {
      call: {
        name: "send_message_to_thread",
        input: { thread_id: "t9", message: "Hello" },
        details: { error: "Unknown thread: t9" },
      },
    },
    {
      call: {
        name: "create_child_thread",
        input: { prompt: "Child" },
        result: "No worktree",
        isError: true,
      },
    },
    { call: { name: "set_stage", input: { stage: "build" }, details: { error: gate } } },
  ]);
  try {
    await expect(boxes(window)).toHaveCount(3);
    for (const index of [0, 1, 2]) {
      const box = boxes(window).nth(index);
      await expect(box.getByTestId("event-box-toggle")).toHaveAttribute("aria-expanded", "false");
      await expect(box.getByTestId("event-box-failure")).toContainText("Not done");
    }
    await expect(boxes(window).nth(0)).toContainText("Unknown thread: t9");
    await expect(boxes(window).nth(1)).toContainText("No worktree");

    // A clamped line is still in the text, so compare where it is drawn with the visible box.
    const inView = (line: string) =>
      boxes(window)
        .nth(2)
        .locator(".event-box__failure-text")
        .evaluate((element, wanted) => {
          const node = [...element.childNodes].find((child) =>
            child.textContent?.includes(wanted),
          )!;
          const range = document.createRange();
          range.setStart(node, node.textContent!.indexOf(wanted));
          range.setEnd(node, node.textContent!.indexOf(wanted) + wanted.length);
          return range.getBoundingClientRect().bottom <= element.getBoundingClientRect().bottom + 1;
        }, line);
    for (let line = 1; line <= 10; line += 1)
      expect(await inView(`Gate line ${line}`), `Gate line ${line}`).toBe(line <= 4);
    await boxes(window).nth(2).getByTestId("event-box-toggle").click();
    await expect.poll(() => inView("Gate line 10")).toBe(true);
  } finally {
    await harness.close();
  }
});

test("a long question heading keeps its outcome in view", async () => {
  test.setTimeout(180_000);
  const { harness, window } = await openSavedThread("Long question", [
    {
      data: "pi-gui.question",
      value: {
        requestId: "q1",
        question: {
          kind: "select",
          title: "Long heading ".repeat(40),
          options: ["Red", "Blue"],
        },
      },
    },
    {
      data: "pi-gui.question",
      value: {
        requestId: "q1",
        outcome: { type: "picked", option: "Blue", at: new Date().toISOString() },
      },
    },
  ]);
  try {
    const toggle = window.getByTestId("question-record-toggle");
    const expectOutcomeInHeader = async () => {
      const outcome = (await window.getByTestId("question-record-outcome").boundingBox())!;
      const header = (await toggle.boundingBox())!;
      expect(outcome.x).toBeGreaterThanOrEqual(header.x);
      expect(outcome.x + outcome.width).toBeLessThanOrEqual(header.x + header.width);
    };
    await expectOutcomeInHeader();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expectOutcomeInHeader();
  } finally {
    await harness.close();
  }
});
