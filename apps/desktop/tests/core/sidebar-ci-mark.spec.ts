import { execFile } from "node:child_process";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import {
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const run = promisify(execFile);
const PR_URL = "https://github.com/acme/widgets/pull/21";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread.
const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

let replies = 0;

export default function scriptedProvider(pi) {
  pi.registerProvider("ci-mark-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "ci-mark-test",
    models: [{
      id: "scripted",
      name: "Scripted",
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 4096,
    }],
    streamSimple(model) {
      replies += 1;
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
      stream.push({ type: "start", partial: { ...message, content: [] } });
      stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
      stream.push({ type: "done", reason: "stop", message });
      return stream;
    },
  });
}
`;

async function sendMessage(window: Page, text: string): Promise<void> {
  await window.getByTestId("composer").click();
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

const assistantReplies = (window: Page) =>
  window.locator(".timeline-item--assistant .message__content");

test("the lifecycle plugin drives the CI mark", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("ci-mark");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "monitor", taskName: "Ship it", change: "ship-it" }),
  );

  // A fake `gh` first on PATH: `pr list` lists PR #21; every other call prints the file the test
  // rewrites between turns.
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  const reply = join(bin, "reply.json");
  const list = [{ number: 21, url: PR_URL, state: "OPEN", isDraft: false }];
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "api graphql"*) cat "${reply}.graphql" ;;`,
      `  "pr list"*) echo '${JSON.stringify(list)}' ;;`,
      `  *) cat "${reply}" ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  const setChecks = (check: Record<string, unknown>) => {
    const pr = JSON.stringify({
      number: 21,
      url: PR_URL,
      state: "OPEN",
      isDraft: false,
      mergeable: "MERGEABLE",
      statusCheckRollup: [{ __typename: "CheckRun", ...check }],
    });
    return Promise.all([writeFile(reply, pr), writeFile(`${reply}.graphql`, graphqlAnswer(pr))]);
  };
  await setChecks({ status: "IN_PROGRESS", conclusion: "" });

  await writeProjectExtension(worktree, "a-provider.ts", providerSource);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "ci-mark-test",
      defaultModel: "scripted",
      enabledModels: ["ci-mark-test/scripted"],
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
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, worktree);
    await startThreadFromSurface(window, { prompt: "How are the checks?" });
    await expect(assistantReplies(window)).toHaveText(["Reply 1."], { timeout: 60_000 });
    const lead = window.locator(".session-row--active");
    const mark = lead.locator(".session-row__status--ci");
    const badge = lead.locator(".session-row__stage");

    await expect(lead).toHaveAttribute("data-sidebar-indicator", "ci");
    await expect(mark).toHaveCount(1);
    await expect(mark).toHaveAttribute("title", "Waiting for CI checks");
    await expect(badge).toHaveText("Merge");

    await setChecks({ status: "COMPLETED", conclusion: "FAILURE" });
    await sendMessage(window, "And now?");
    await expect(assistantReplies(window)).toHaveText(["Reply 1.", "Reply 2."], {
      timeout: 60_000,
    });
    await expect(mark).toHaveCount(0);
    // The background window is not focused, so the lead's own new reply counts as unseen.
    await lead.click();
    await expect(lead).toHaveAttribute("data-sidebar-indicator", "none");
    await expect(badge).toHaveText("Merge");

    await setChecks({ status: "COMPLETED", conclusion: "SUCCESS" });
    await sendMessage(window, "And now?");
    await expect(assistantReplies(window)).toHaveText(["Reply 1.", "Reply 2.", "Reply 3."], {
      timeout: 60_000,
    });
    await expect(mark).toHaveCount(0);
    await expect(badge).toHaveText("Ready");
  } finally {
    await harness.close();
  }
});
