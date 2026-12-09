import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  selectSession,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const PROVIDER_ID = "record-test";
const MODEL_ID = "scripted";
const THREAD_TITLE = "Question records";

const extensionSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function questionRecords(pi) {
  let ui;
  pi.on("session_start", (_event, ctx) => {
    ui = ctx.ui;
  });
  pi.registerProvider("record-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "record-test",
    models: [{
      id: "scripted",
      name: "Scripted records",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context, options) {
      const message = (text) => ({
        role: "assistant",
        content: [{ type: "text", text }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: Date.now(),
      });
      const last = [...context.messages].reverse().find((m) => m.role === "user");
      const lastText = typeof last?.content === "string"
        ? last.content
        : (last?.content ?? []).map((part) => part.text ?? "").join("");
      const stream = createAssistantMessageEventStream();
      void (async () => {
        stream.push({ type: "start", partial: message("") });
        if (lastText.trim() === "ask while running") {
          stream.push({ type: "text_delta", contentIndex: 0, delta: "Asking.", partial: message("Asking.") });
          await ui.select("Which file?", ["a.ts", "b.ts"], options?.signal ? { signal: options.signal } : undefined);
          const done = message("Asked.");
          stream.push({ type: "text_delta", contentIndex: 0, delta: "Asked.", partial: done });
          stream.push({ type: "done", reason: "stop", message: done });
          return;
        }
        const done = message("Done.");
        stream.push({ type: "text_delta", contentIndex: 0, delta: "Done.", partial: done });
        stream.push({ type: "done", reason: "stop", message: done });
      })();
      return stream;
    },
  });
  pi.registerCommand("ask-abort", {
    description: "Ask a choice the extension closes itself",
    handler: async () => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 1500);
      await ui.select("Extension abort", ["A", "B"], { signal: controller.signal });
    },
  });
  pi.registerCommand("ask-plain", {
    description: "Ask a confirmation without tabs",
    handler: async () => {
      await ui.confirm("Delete the branch?", "## Effect\n\n- The branch **old-work** is removed.");
    },
  });
  pi.registerCommand("ask-color", {
    description: "Ask a choice",
    handler: async () => {
      await ui.select("Pick a color\n\n## Why\n\nThe **theme** needs one.", ["Red", "Blue"]);
    },
  });
  pi.registerCommand("ask-approval", {
    description: "Ask an approval with tabs",
    handler: async () => {
      await ui.confirm("Approve design: Records", "The summary", {
        tabs: [
          { label: "Proposal", markdown: "Proposal text" },
          { label: "Design", markdown: "Design text" },
        ],
      });
    },
  });
}
`;

async function sendComposer(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.click();
  await composer.fill(text);
  await expect(composer).toHaveValue(text);
  await composer.press("Enter");
  await expect(composer).toHaveValue("");
}

async function setup() {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("question-records");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: PROVIDER_ID,
      defaultModel: MODEL_ID,
      enabledModels: [`${PROVIDER_ID}/${MODEL_ID}`],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await writeProjectExtension(workspacePath, "question-records.ts", extensionSource);
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });
  return { launch, workspacePath };
}

test("an answered question is kept in the thread, collapsed, and survives relaunch", async () => {
  test.setTimeout(180_000);
  const { launch, workspacePath } = await setup();

  const firstRun = await launch();
  try {
    const window = await firstRun.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, THREAD_TITLE);
    const records = window.getByTestId("question-record");

    await sendComposer(window, "hello");
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveText([
      "Done.",
    ]);

    await sendComposer(window, "/ask-color ");
    const card = window.getByRole("region", { name: "Pick a color" });
    await expect(card).toBeVisible();
    await expect(records).toHaveCount(0);
    await card.getByRole("button", { name: "Blue" }).click();
    await expect(records).toHaveCount(1);
    const first = records.first();
    await expect(first.getByTestId("question-record-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(first.getByTestId("question-record-heading")).toHaveText("Pick a color");
    await expect(first.getByTestId("question-record-outcome")).toHaveText("Blue");
    await expect(first.getByTestId("question-record-body")).toHaveCount(0);
    await expect(first).not.toContainText("theme needs one");
    await first.getByTestId("question-record-toggle").click();
    await expect(first.getByRole("heading", { name: "Why" })).toBeVisible();
    await expect(first.locator("strong", { hasText: "theme" })).toHaveText("theme");
    const colorOptions = first.getByTestId("question-record-options").getByRole("listitem");
    await expect(colorOptions).toHaveCount(2);
    await expect(colorOptions.filter({ hasText: "Blue" })).toHaveAttribute("aria-current", "true");
    await expect(colorOptions.filter({ hasText: "Red" })).not.toHaveAttribute(
      "aria-current",
      "true",
    );

    await sendComposer(window, "/ask-approval ");
    await expect(window.getByTestId("extension-dialog-confirm")).toBeVisible();
    await expect(records).toHaveCount(1);
    await window.getByTestId("extension-dialog-confirm").click();
    await expect(records).toHaveCount(2);
    const second = records.nth(1);
    await expect(second.getByTestId("question-record-heading")).toHaveText(
      "Approve design: Records",
    );
    await expect(second.getByTestId("question-record-outcome")).toHaveText("Confirm");
    await expect(second.getByTestId("question-record-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(second.getByTestId("question-record-body")).toHaveCount(0);
    await expect(second.getByRole("tab")).toHaveCount(0);
    await expect(second).not.toContainText("Proposal text");
    await second.getByTestId("question-record-toggle").click();
    await expect(second.getByRole("tab", { name: "Proposal" })).toBeVisible();
    await second.getByRole("tab", { name: "Design" }).click();
    await expect(second.getByTestId("question-card-body")).toContainText("Design text");

    await sendComposer(window, "/ask-plain ");
    await expect(window.getByTestId("extension-dialog-cancel")).toBeVisible();
    await expect(records).toHaveCount(2);
    await window.getByTestId("extension-dialog-cancel").click();
    await expect(records).toHaveCount(3);
    const third = records.nth(2);
    await expect(third.getByTestId("question-record-heading")).toHaveText("Delete the branch?");
    await expect(third.getByTestId("question-record-outcome")).toHaveText("Cancel");
    await expect(third.getByTestId("question-record-body")).toHaveCount(0);
    await expect(third.getByTestId("question-record-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(third).not.toContainText("old-work");
    await third.getByTestId("question-record-toggle").click();
    const body = third.getByTestId("question-record-body");
    await expect(body.getByRole("heading", { name: "Effect" })).toBeVisible();
    const item = body.getByRole("listitem").filter({ hasText: "old-work" });
    await expect(item.locator("strong")).toHaveText("old-work");
    await expect(body).not.toContainText("##");
    await expect(body).not.toContainText("**");
    const planOptions = third.getByTestId("question-record-options").getByRole("listitem");
    await expect(planOptions).toHaveText([/Confirm/, /Cancel/]);
    await expect(planOptions.filter({ hasText: "Cancel" })).toHaveAttribute("aria-current", "true");
    await expect(planOptions.filter({ hasText: "Confirm" })).not.toHaveAttribute(
      "aria-current",
      "true",
    );

    for (let index = 0; index < 3; index += 1) {
      await expect(
        records.nth(index).getByRole("button", { name: /^(Red|Blue|Confirm|Cancel|Dismiss)$/ }),
      ).toHaveCount(0);
    }
  } finally {
    await firstRun.close();
  }

  const secondRun = await launch();
  try {
    const window = await secondRun.firstWindow();
    await selectSession(window, THREAD_TITLE);
    const records = window.getByTestId("question-record");
    await expect(records).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await expect(records.nth(index).getByTestId("question-record-toggle")).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    }
    const outcomes = records.getByTestId("question-record-outcome");
    await expect(outcomes).toHaveText(["Blue", "Confirm", "Cancel"]);
  } finally {
    await secondRun.close();
  }
});

test("a record says the question was answered by a typed reply, stopped or dismissed", async () => {
  test.setTimeout(180_000);
  const { launch, workspacePath } = await setup();

  const app = await launch();
  try {
    const window = await app.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, THREAD_TITLE);
    const records = window.getByTestId("question-record");
    const send = window.getByTestId("send");

    await sendComposer(window, "ask while running");
    await expect(window.getByRole("region", { name: "Which file?" })).toBeVisible();
    await sendComposer(window, "use c.ts instead");
    await expect(window.getByRole("region", { name: "Which file?" })).toHaveCount(0);
    await expect(records).toHaveCount(1);
    await expect(records.first().getByTestId("question-record-heading")).toHaveText("Which file?");
    await expect(records.first().getByTestId("question-record-outcome")).toHaveText(
      "Answered by typed reply",
    );
    await expect(send).not.toHaveAttribute("aria-label", "Stop run", { timeout: 60_000 });

    await sendComposer(window, "ask while running");
    await expect(window.getByRole("region", { name: "Which file?" })).toBeVisible();
    await expect(send).toHaveAttribute("aria-label", "Stop run");
    await send.click();
    await expect(records).toHaveCount(2);
    await expect(records.nth(1).getByTestId("question-record-outcome")).toHaveText(
      "Closed because the run stopped",
    );
    await expect(send).not.toHaveAttribute("aria-label", "Stop run", { timeout: 60_000 });

    await sendComposer(window, "/ask-color ");
    await window.getByTestId("extension-dialog-cancel").click();
    await expect(records).toHaveCount(3);
    await expect(records.nth(2).getByTestId("question-record-outcome")).toHaveText("Dismissed");
  } finally {
    await app.close();
  }
});

test("a question its extension closes is never shown as a card and a record at once", async () => {
  test.setTimeout(180_000);
  const { launch, workspacePath } = await setup();

  const app = await launch();
  try {
    const window = await app.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, THREAD_TITLE);
    await sendComposer(window, "hello");
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveText([
      "Done.",
    ]);
    await window.evaluate(() => {
      const w = window as unknown as { questionOverlap?: boolean };
      new MutationObserver(() => {
        if (
          document.querySelector('[data-testid="extension-dialog"]') &&
          document.querySelector('[data-testid="question-record"]')
        ) {
          w.questionOverlap = true;
        }
      }).observe(document.body, { childList: true, subtree: true, attributes: true });
    });

    await sendComposer(window, "/ask-abort ");
    const card = window.getByRole("region", { name: "Extension abort" });
    await expect(card).toBeVisible();
    await expect(card).toHaveCount(0, { timeout: 15_000 });
    const records = window.getByTestId("question-record");
    await expect(records).toHaveCount(1);
    await expect(records.first().getByTestId("question-record-outcome")).toHaveText(
      "Closed without an answer",
    );
    const overlap = await window.evaluate(
      () => (window as unknown as { questionOverlap?: boolean }).questionOverlap === true,
    );
    expect(overlap).toBe(false);
  } finally {
    await app.close();
  }
});
