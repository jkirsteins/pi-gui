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
import { answerCard } from "../helpers/question-cards";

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
    streamSimple(model) {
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
      const stream = createAssistantMessageEventStream();
      void (async () => {
        stream.push({ type: "start", partial: message("") });
        const done = message("Done.");
        stream.push({ type: "text_delta", contentIndex: 0, delta: "Done.", partial: done });
        stream.push({ type: "done", reason: "stop", message: done });
      })();
      return stream;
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
      await ui.confirm("Approve design: Records", "## Summary\n\n- The scenario **one** passes.", {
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

    const expectOpen = async (record: ReturnType<typeof records.nth>) => {
      await expect(record).toHaveAttribute("data-open", "true");
      await expect(record).toHaveAttribute("data-event-kind", "question");
      await expect(record.getByTestId("question-record-waiting")).toHaveText(
        "Waiting for your answer",
      );
      await expect(record.getByTestId("question-record-toggle")).toHaveCount(0);
      await expect(record.getByTestId("question-record-options")).toHaveCount(0);
    };
    const expectCollapsed = async (
      record: ReturnType<typeof records.nth>,
      heading: string,
      outcome: string,
    ) => {
      await expect(record.getByTestId("question-record-heading")).toHaveText(heading);
      await expect(record.getByTestId("question-record-outcome")).toHaveText(outcome);
      await expect(record.getByTestId("question-record-toggle")).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      await expect(record.getByTestId("question-record-body")).toHaveCount(0);
    };

    await sendComposer(window, "/ask-color ");
    const card = window.getByRole("region", { name: "Pick a color" });
    await expect(card).toBeVisible();
    await expect(records).toHaveCount(1);
    const first = records.first();
    await expectOpen(first);
    await expect(first.getByTestId("question-record-heading")).toHaveText("Pick a color");
    await expect(first.getByRole("heading", { name: "Why" })).toBeVisible();
    await answerCard(window, "Blue", undefined, card);
    await expectCollapsed(first, "Pick a color", "Blue");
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
    await expect(window.getByTestId("extension-dialog-cancel")).toBeVisible();
    await expect(records).toHaveCount(2);
    const second = records.nth(1);
    await expectOpen(second);
    await expect(second.getByRole("tab")).toHaveText(["Proposal", "Design"]);
    await expect(second.getByRole("tab", { name: "Proposal" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(second.getByRole("tabpanel")).toContainText("Proposal text");
    await window.getByTestId("extension-dialog-cancel").click();
    await expectCollapsed(second, "Approve design: Records", "Cancel");
    await expect(second).not.toContainText("Proposal text");
    await second.getByTestId("question-record-toggle").click();
    await expect(second.getByRole("tab")).toHaveText(["Proposal", "Design"]);
    await expect(second.getByRole("tab", { name: "Proposal" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(second.getByRole("tabpanel")).toContainText("Proposal text");
    await second.getByRole("tab", { name: "Design" }).click();
    await expect(second.getByRole("tabpanel")).toContainText("Design text");
    const approvalOptions = second.getByTestId("question-record-options").getByRole("listitem");
    await expect(approvalOptions).toHaveText([/Confirm/, /Cancel/]);
    await expect(approvalOptions.filter({ hasText: "Cancel" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(approvalOptions.filter({ hasText: "Confirm" })).not.toHaveAttribute(
      "aria-current",
      "true",
    );

    await sendComposer(window, "/ask-color ");
    await expect(window.getByTestId("extension-dialog-cancel")).toBeVisible();
    await expect(records).toHaveCount(3);
    const third = records.nth(2);
    await expectOpen(third);
    await window.getByTestId("extension-dialog-cancel").click();
    await expectCollapsed(third, "Pick a color", "Not answered");
    await expect(third).not.toContainText("theme needs one");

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
    await expect(window.getByTestId("question-record-body")).toHaveCount(0);
    await expect(records.getByTestId("question-record-outcome")).toHaveText([
      "Blue",
      "Cancel",
      "Not answered",
    ]);
    await records.nth(1).getByTestId("question-record-toggle").click();
    await expect(records.nth(1).getByRole("tab")).toHaveText(["Proposal", "Design"]);
  } finally {
    await secondRun.close();
  }
});
