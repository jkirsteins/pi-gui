import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { selectedRef, sessionOf } from "../helpers/stop-work-rig";

const run = promisify(execFile);
const QUESTION = "PR #21 is ready. Merge it?";
const APPROVAL =
  "The user approved merging PR #21 from the merge card. It is in the merge queue for acme/widgets into jk. Do not merge until pi-gui tells you this task is at the head of the merge queue.";
const HELD_PROMPT = "Hold this reply";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread. Each
// call logs the last message the model received. A reply to HELD_PROMPT waits until the release
// file exists.
const providerSource = (logPath: string, releasePath: string) => String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { appendFileSync, existsSync } from "node:fs";

let replies = 0;

function lastText(message) {
  if (typeof message?.content === "string") return message.content;
  return (message?.content ?? []).map((part) => part.text ?? "").join("");
}

export default function scriptedProvider(pi) {
  pi.registerProvider("merge-card-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "merge-card-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model, context) {
      replies += 1;
      const last = context.messages.at(-1);
      appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ role: last?.role, text: lastText(last) }) + "\n");
      const text = "Reply " + replies + ".";
      const message = {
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
      };
      const stream = createAssistantMessageEventStream();
      const finish = () => {
        stream.push({ type: "start", partial: { ...message, content: [] } });
        stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
        stream.push({ type: "done", reason: "stop", message });
      };
      if (lastText(last).includes(${JSON.stringify(HELD_PROMPT)})) {
        const wait = () => (existsSync(${JSON.stringify(releasePath)}) ? finish() : setTimeout(wait, 50));
        wait();
      } else {
        finish();
      }
      return stream;
    },
  });
}
`;

const PR_URL = "https://github.com/acme/widgets/pull/21";

async function launchMonitorTask(options: { summary?: string } = {}) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("merge-card");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({
      stage: "monitor",
      taskName: "Ready task",
      change: "ready-task",
      ...(options.summary ? { summary: options.summary } : {}),
    }),
  );

  // A fake `gh` first on PATH: the app's pull request list sees PR #21, and the lifecycle
  // plugin's readiness check sees it ready.
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  const pr = {
    number: 21,
    state: "OPEN",
    isDraft: false,
    mergeable: "MERGEABLE",
    url: PR_URL,
    baseRefName: "jk",
  };
  const list = [{ number: 21, url: PR_URL, state: "OPEN", isDraft: false }];
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "api repos/"*) exit 1 ;;`,
      `  "pr list"*) echo '${JSON.stringify(list)}' ;;`,
      `  "api graphql"*) echo '${graphqlAnswer(JSON.stringify({ ...pr, statusCheckRollup: [] }))}' ;;`,
      `  *) echo '${JSON.stringify({ ...pr, statusCheckRollup: [] })}' ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);

  const modelLog = join(userDataDir, "model.log");
  const release = join(userDataDir, "release");
  await writeProjectExtension(worktree, "a-provider.ts", providerSource(modelLog, release));
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "merge-card-test",
      defaultModel: "scripted",
      enabledModels: ["merge-card-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [worktree],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` },
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, worktree);
  await startThreadFromSurface(window, { prompt: "How is the pull request?" });
  const card = window.getByRole("region", { name: QUESTION });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const modelInputs = async () =>
    (await readFile(modelLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { role?: string; text: string });
  const releaseReply = () => writeFile(release, "");
  return { harness, window, card, modelInputs, releaseReply };
}

async function sendMessage(window: Page, text: string): Promise<void> {
  await window.getByTestId("composer").click();
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

async function pendingQuestionCount(window: Page): Promise<number> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).reduce(
    (total, ui) => total + ui.pendingDialogs.length,
    0,
  );
}

const assistantReplies = (window: Page) =>
  window.locator(".timeline-item--assistant .message__content");

test("a ready monitor lead is offered the merge card, and a Merge option with a note sends merge-queued", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, modelInputs } = await launchMonitorTask();
  try {
    await expect(card.getByRole("checkbox")).toHaveText([
      "Merge and archive",
      "Merge, keep open",
      "Not yet",
    ]);
    const composerBox = await window.getByTestId("composer").boundingBox();
    const cardBox = await card.boundingBox();
    expect(cardBox && composerBox && cardBox.y + cardBox.height <= composerBox.y).toBe(true);
    await expect(window.locator(".session-row--active")).toHaveAttribute(
      "data-sidebar-indicator",
      "waiting",
    );
    await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Send message");
    await expect(assistantReplies(window)).toHaveText(["Reply 1."]);

    await answerCard(window, "Merge, keep open", "bump the version", card);

    const approval = window.getByTestId("timeline-custom-message").filter({
      has: window.locator(".timeline-item__custom-type", { hasText: "merge-queued" }),
    });
    await expect(approval).toHaveCount(1);
    await expect(approval).toContainText(APPROVAL);
    await expect(assistantReplies(window)).toHaveText(["Reply 1.", "Reply 2."]);
    expect((await modelInputs()).at(1)).toEqual({
      role: "user",
      text: `${APPROVAL}\n\nThe user added: bump the version`,
    });
  } finally {
    await harness.close();
  }
});

test("text alone on the merge card closes it and reaches the lead as a reply", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, modelInputs } = await launchMonitorTask();
  try {
    await expect(assistantReplies(window)).toHaveText(["Reply 1."]);
    await answerCard(window, undefined, "wait for QA", card);

    await expect(assistantReplies(window)).toHaveText(["Reply 1.", "Reply 2."]);
    expect((await modelInputs()).at(1)).toEqual({ role: "user", text: "wait for QA" });
    await expect(
      window.getByTestId("timeline-custom-message").filter({
        has: window.locator(".timeline-item__custom-type", { hasText: "merge-queued" }),
      }),
    ).toHaveCount(0);
    await expect(card).toHaveCount(1);
    await expect.poll(() => pendingQuestionCount(window)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("typing a message while the merge card is open closes it, and one card is offered after the reply", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, modelInputs, releaseReply } = await launchMonitorTask();
  try {
    await sendMessage(window, HELD_PROMPT);
    // The model has the message but has not replied yet: the card is already closed.
    await expect.poll(async () => (await modelInputs()).at(-1)?.text).toBe(HELD_PROMPT);
    await expect(card).toHaveCount(0);
    expect(await pendingQuestionCount(window)).toBe(0);
    await expect(assistantReplies(window)).toHaveText(["Reply 1."]);

    await releaseReply();
    await expect(assistantReplies(window)).toHaveText(["Reply 1.", "Reply 2."]);
    await expect(card).toBeVisible();
    await expect(card).toHaveCount(1);
    await expect.poll(() => pendingQuestionCount(window)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("the merge card shows the pull request the app tracks", async () => {
  test.setTimeout(120_000);
  const { harness, window, card } = await launchMonitorTask({ summary: "Ships it." });
  try {
    const lead = await selectedRef(window);
    await expect
      .poll(async () => (await sessionOf(window, lead))?.pullRequests, { timeout: 30_000 })
      .toEqual([{ url: PR_URL, repository: "acme/widgets", number: 21, state: "open" }]);

    await sendMessage(window, "Any news?");
    await expect(assistantReplies(window)).toHaveText(["Reply 1.", "Reply 2."]);
    await expect(card).toBeVisible();
    const record = window.locator('[data-testid="question-record"][data-open="true"]');
    await expect(record.getByTestId("question-record-heading")).toHaveText(QUESTION);
    await expect(record.getByRole("link", { name: "#21" })).toHaveAttribute("href", PR_URL);
    await expect(record.getByTestId("question-record-body")).toContainText("Ships it.");
  } finally {
    await harness.close();
  }
});
