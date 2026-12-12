import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  replaceToolLaunchers,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const run = promisify(execFile);
const QUESTION =
  "This project has no OpenSpec, so the task lifecycle is off in this thread: no stages, no edit guard and no always-push. Set up OpenSpec and the lifecycle now? This initialises OpenSpec and adds agent instructions in the primary checkout, and commits only those files.";
const SETUP_OPTION = "Set up OpenSpec and the lifecycle (recommended)";
const CONTINUE_OPTION = "Continue without the lifecycle";
const OFF_STATUS = "Lifecycle off: no OpenSpec in this project";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread.
const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function scriptedProvider(pi) {
  pi.registerProvider("setup-offer-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "setup-offer-test",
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
      const text = "Working without the lifecycle.";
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

async function launchUnsetProject(
  envOverrides?: Record<string, string>,
  prepare?: (repo: string) => Promise<void>,
) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("lifecycle-setup-offer");
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await writeProjectExtension(worktree, "provider.ts", providerSource);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "setup-offer-test",
      defaultModel: "scripted",
      enabledModels: ["setup-offer-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await prepare?.(repo);
  const primaryHead = (await run("git", ["rev-parse", "HEAD"], { cwd: repo })).stdout.trim();
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [worktree],
    scrubProviderEnv: true,
    testMode: "background",
    ...(envOverrides ? { envOverrides } : {}),
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, worktree);
  await startThreadFromSurface(window, { prompt: "Add a dark mode toggle." });
  const card = window.getByRole("region", { name: QUESTION });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const declined = async () =>
    (
      await run("git", ["config", "--local", "--get", "lifecycle.setup"], { cwd: repo }).catch(
        () => ({ stdout: "" }),
      )
    ).stdout.trim();
  const head = async () => (await run("git", ["rev-parse", "HEAD"], { cwd: repo })).stdout.trim();
  return { harness, window, card, repo, primaryHead, declined, head };
}

test("a task-worktree thread without OpenSpec shows Lifecycle off and the setup card", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, declined } = await launchUnsetProject();
  try {
    const options = card.locator(".question-card__option");
    await expect(options).toHaveText([SETUP_OPTION, CONTINUE_OPTION]);
    await expect(options.first()).toHaveText(SETUP_OPTION);
    await expect(window.getByTestId("extension-dock-summary")).toHaveText(OFF_STATUS);

    await options.filter({ hasText: CONTINUE_OPTION }).click();
    await expect(card).toHaveCount(0);
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveText([
      "Working without the lifecycle.",
    ]);
    await expect(window.getByTestId("extension-dock-summary")).toHaveText(OFF_STATUS);
    expect(await declined()).toBe("declined");
  } finally {
    await harness.close();
  }
});

test("stop closes the setup card without setting up or declining", async () => {
  test.setTimeout(120_000);
  const { harness, window, card, primaryHead, declined, head } = await launchUnsetProject();
  try {
    const stop = window.getByRole("button", { name: "Stop run", exact: true });
    await expect(stop).toBeVisible();
    await stop.click();

    await expect(card).toHaveCount(0, { timeout: 10_000 });
    await expect(stop).toHaveCount(0);
    await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Send message");
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(0);
    expect(await head()).toBe(primaryHead);
    expect(await declined()).toBe("");
  } finally {
    await harness.close();
  }
});

test("setup from the card runs the bundled openspec", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const standIns = join(userDataDir, "stand-ins");
  const log = join(userDataDir, "stand-in.log");
  await mkdir(standIns, { recursive: true });
  const standIn = `#!/bin/sh\necho "$@" >> '${log}'\nexit 1\n`;
  await writeFile(join(standIns, "openspec"), standIn);
  await chmod(join(standIns, "openspec"), 0o755);
  const { harness, card, repo, primaryHead, head } = await launchUnsetProject({
    PATH: [standIns, process.env.PATH ?? ""].join(delimiter),
    PI_APP_TEST_EXACT_PATH: "1",
    PI_APP_TEST_BUNDLED_TOOLS: "1",
  });
  try {
    await replaceToolLaunchers(harness, { openspec: standIn });
    await card.locator(".question-card__option", { hasText: SETUP_OPTION }).click();
    await expect.poll(head, { timeout: 60_000 }).not.toBe(primaryHead);
    const added = (
      await run("git", ["diff", "--name-status", `${primaryHead}..HEAD`], { cwd: repo })
    ).stdout;
    expect(added).toContain("A\topenspec/config.yaml");
    expect(
      (
        await run("git", ["rev-list", "--count", `${primaryHead}..HEAD`], { cwd: repo })
      ).stdout.trim(),
    ).toBe("1");
    expect(await readFile(log, "utf8").catch(() => "")).toBe("");
  } finally {
    await harness.close();
  }
});

test("a failed setup shows Lifecycle setup failed and holds the thread until the user opts out", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const standIns = join(userDataDir, "stand-ins");
  await mkdir(standIns, { recursive: true });
  const standIn = `#!/bin/sh\nexit 1\n`;
  await writeFile(join(standIns, "openspec"), standIn);
  await chmod(join(standIns, "openspec"), 0o755);
  const { harness, window, card, primaryHead, head } = await launchUnsetProject(
    {
      PATH: [standIns, process.env.PATH ?? ""].join(delimiter),
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_BUNDLED_TOOLS: "1",
    },
    async (repo) => {
      const hook = join(repo, ".git", "hooks", "pre-commit");
      await writeFile(hook, '#!/bin/sh\necho "hook says no" >&2\nexit 1\n');
      await chmod(hook, 0o755);
    },
  );
  try {
    await replaceToolLaunchers(harness, { openspec: standIn });
    await card.locator(".question-card__option", { hasText: SETUP_OPTION }).click();
    const recovery = window.getByRole("region", { name: /^Lifecycle setup failed/ });
    await expect(recovery).toBeVisible({ timeout: 60_000 });
    await expect(recovery.locator(".question-card__option")).toHaveText([
      "Retry setup",
      "Commit without hooks",
      CONTINUE_OPTION,
    ]);
    const dock = window.getByTestId("extension-dock-summary");
    await expect(dock).toContainText("Lifecycle setup failed: ");
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(0);

    await window.getByRole("button", { name: "Stop run", exact: true }).click();
    await expect(recovery).toHaveCount(0, { timeout: 10_000 });
    await expect(window.getByTestId("send")).toHaveAttribute("aria-label", "Send message");
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(0);
    await expect(dock).toContainText("Lifecycle setup failed: ");

    await window.getByTestId("composer").fill("Go on.");
    await window.getByTestId("send").click();
    await expect(recovery).toBeVisible({ timeout: 30_000 });
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(0);

    await recovery.locator(".question-card__option", { hasText: CONTINUE_OPTION }).click();
    await expect(window.locator(".timeline-item--assistant .message__content")).toHaveText([
      "Working without the lifecycle.",
    ]);
    await expect(dock).toHaveText(OFF_STATUS);
    expect(await head()).toBe(primaryHead);
  } finally {
    await harness.close();
  }
});
