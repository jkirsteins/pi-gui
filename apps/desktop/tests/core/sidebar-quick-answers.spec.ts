import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  chooseThreadGrouping,
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  openNewThread,
  seedAgentDir,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const run = promisify(execFile);
const MERGE_QUESTION = "PR #21 is ready. Merge it?";
const ARCHIVE_QUESTION = "Task done. Archive this thread?";
const APPROVAL = "The user approved merging PR #21 from the merge card. Merge it now.";

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in the thread. Each
// call logs the last message the model received.
const providerSource = (logPath: string) => String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { appendFileSync } from "node:fs";

let replies = 0;

function lastText(message) {
  if (typeof message?.content === "string") return message.content;
  return (message?.content ?? []).map((part) => part.text ?? "").join("");
}

export default function scriptedProvider(pi) {
  pi.registerProvider("sidebar-quick-answers-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "sidebar-quick-answers-test",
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
      finish();
      return stream;
    },
  });
}
`;

const QUESTIONS = { monitor: MERGE_QUESTION, done: ARCHIVE_QUESTION } as const;

async function launchLead(stage: "monitor" | "done", options: { quickAnswers: boolean }) {
  const question = QUESTIONS[stage];
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const repo = await makeGitWorkspace("sidebar-quick-answers");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "task", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi", "task"), { recursive: true });
  await writeFile(
    join(worktree, ".pi", "task", "state.json"),
    JSON.stringify({ stage, taskName: "Quick task", change: "quick-task" }),
  );

  // A fake `gh` first on PATH: the lifecycle plugin's readiness check sees a ready PR #21.
  const bin = join(userDataDir, "bin");
  await mkdir(bin, { recursive: true });
  const pr = { number: 21, state: "OPEN", isDraft: false, mergeable: "MERGEABLE" };
  await writeFile(
    join(bin, "gh"),
    `#!/bin/sh\necho '${JSON.stringify({ ...pr, statusCheckRollup: [] })}'\n`,
  );
  await chmod(join(bin, "gh"), 0o755);

  const modelLog = join(userDataDir, "model.log");
  await writeProjectExtension(worktree, "a-provider.ts", providerSource(modelLog));
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "sidebar-quick-answers-test",
      defaultModel: "scripted",
      enabledModels: ["sidebar-quick-answers-test/scripted"],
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
  await startThreadFromSurface(window, { prompt: "How is the task?" });
  const card = window.getByRole("region", { name: question });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const state = await getDesktopState(window);
  const lead: SessionRef = {
    workspaceId: state.selectedWorkspaceId,
    sessionId: state.selectedSessionId,
  };
  if (options.quickAnswers) await setQuickAnswers(window, true);
  const modelInputs = async () =>
    (await readFile(modelLog, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { role?: string; text: string });
  const row = window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);
  const quickAnswer = window.locator(".sidebar").getByRole("group", { name: question });
  return { harness, window, card, lead, row, quickAnswer, modelInputs };
}

async function setQuickAnswers(window: Page, on: boolean): Promise<void> {
  await window.evaluate((value) => {
    window.localStorage.setItem("pi-gui:sidebar-quick-answers", value ? "on" : "off");
    window.dispatchEvent(new Event("pi-gui:sidebar-quick-answers-change"));
  }, on);
}

async function pendingDialogIds(window: Page): Promise<string[]> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).flatMap((ui) =>
    ui.pendingDialogs.map((dialog) => dialog.requestId),
  );
}

async function pendingDialogCount(window: Page): Promise<number> {
  const state = await getDesktopState(window);
  return Object.values(state.sessionExtensionUiBySession).reduce(
    (total, ui) => total + ui.pendingDialogs.length,
    0,
  );
}

async function expectNewThreadScreen(window: Page): Promise<void> {
  expect((await getDesktopState(window)).activeView).toBe("new-thread");
}

test("merge from the sidebar sends merge-approved and closes the card", async () => {
  test.setTimeout(120_000);
  const { harness, window, row, quickAnswer, modelInputs } = await launchLead("monitor", {
    quickAnswers: true,
  });
  try {
    await openNewThread(window);
    await expect(quickAnswer).toBeVisible();
    await expect(quickAnswer).toContainText(MERGE_QUESTION);
    await expect(quickAnswer.getByRole("button")).toHaveText(["Merge", "Not yet"]);
    const rowBox = await row.boundingBox();
    const groupBox = await quickAnswer.boundingBox();
    const sidebarBox = await window.locator(".sidebar").boundingBox();
    expect(rowBox && groupBox && sidebarBox).toBeTruthy();
    const gap = groupBox!.y - (rowBox!.y + rowBox!.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(8);
    for (const button of await quickAnswer.getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(sidebarBox!.x);
      expect(box.x + box.width).toBeLessThanOrEqual(sidebarBox!.x + sidebarBox!.width);
    }

    const [answeredId] = await pendingDialogIds(window);
    await quickAnswer.getByRole("button", { name: "Merge", exact: true }).click();

    await expect(quickAnswer).toHaveCount(0);
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expectNewThreadScreen(window);
    await expect
      .poll(async () => (await modelInputs()).at(1))
      .toEqual({
        role: "user",
        text: APPROVAL,
      });

    await row.locator(".session-row__select").click();
    const approval = window.getByTestId("timeline-custom-message").filter({
      has: window.locator(".timeline-item__custom-type", { hasText: "merge-approved" }),
    });
    await expect(approval).toHaveCount(1);
    // The lead offers a fresh card after the approved turn settles; the answered one is gone.
    expect(await pendingDialogIds(window)).not.toContain(answeredId);
  } finally {
    await harness.close();
  }
});

test("archive task from the sidebar archives the lead", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, quickAnswer } = await launchLead("done", { quickAnswers: true });
  try {
    await openNewThread(window);
    await expect(quickAnswer).toBeVisible();
    await expect(quickAnswer.getByRole("button")).toHaveText(["Archive task", "Keep open"]);

    await quickAnswer.getByRole("button", { name: "Archive task", exact: true }).click();

    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === lead.sessionId)?.archivedAt;
      })
      .toBeTruthy();
    await expect.poll(() => pendingDialogCount(window)).toBe(0);
    await expectNewThreadScreen(window);
    await expect(quickAnswer).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("the quick answer is hidden for the open thread and in a collapsed folder", async () => {
  test.setTimeout(120_000);
  const { harness, window, lead, card, row, quickAnswer } = await launchLead("monitor", {
    quickAnswers: true,
  });
  try {
    await chooseThreadGrouping(window, "workspace");
    await expect(card).toBeVisible();
    await expect(quickAnswer).toHaveCount(0);

    await openNewThread(window);
    await expect(quickAnswer).toBeVisible();

    const folder = window.locator(
      `.workspace-group[data-workspace-id="${lead.workspaceId}"] .workspace-row__select`,
    );
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "false");
    await expect(quickAnswer).toHaveCount(0);
    await folder.click();
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await expect(quickAnswer).toBeVisible();

    await row.locator(".session-row__select").click();
    await expect(card).toBeVisible();
    await expect(quickAnswer).toHaveCount(0);
    expect(await pendingDialogCount(window)).toBe(1);
  } finally {
    await harness.close();
  }
});

test("with the switch off a pending merge card stays out of the sidebar", async () => {
  test.setTimeout(120_000);
  const { harness, window, row, quickAnswer } = await launchLead("monitor", {
    quickAnswers: false,
  });
  try {
    await openNewThread(window);
    await expect(row).toHaveAttribute("data-sidebar-indicator", "waiting");
    await expect(quickAnswer).toHaveCount(0);

    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    const nav = surface.getByRole("navigation", { name: "Settings sections" });
    for (const word of ["quick", "answers"]) {
      await surface.getByLabel("Search settings").fill(word);
      await expect(nav.getByRole("button")).toHaveText(["Experimental features"]);
    }
    await nav.getByRole("button", { name: "Experimental features" }).click();
    const toggle = surface.getByRole("switch", {
      name: "Answer simple questions from the sidebar",
    });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await window.keyboard.press("Escape");
    await expect(surface).toBeHidden();
    // Closing Settings reopens the lead thread, whose own card shows instead.
    await openNewThread(window);
    await expect(quickAnswer).toBeVisible();
  } finally {
    await harness.close();
  }
});
