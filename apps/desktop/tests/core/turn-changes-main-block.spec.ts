import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { LagSummaryRecord } from "../../electron/diagnostics/lag-probe-format";
import { readRecordings } from "../helpers/lag-probe-records";
import {
  commitAllInGitRepo,
  initGitRepo,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
  writeProjectExtension,
  getDesktopState,
  getMainChildRecords,
} from "../helpers/electron-app";

const execFileAsync = promisify(execFile);

// A local scripted provider: "edit files" writes 50 files through Pi's real write tool in
// one assistant message, and "just talk" answers without touching the checkout.
const providerExtension = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

const FILES = Array.from({ length: 50 }, (_, index) => "file-" + index + ".txt");

export default function turnChangesFixture(pi) {
  pi.registerProvider("turn-changes-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "turn-changes-test",
    models: [{
      id: "scripted", name: "Scripted turn changes", reasoning: false,
      input: ["text"], contextWindow: 128000, maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    }],
    streamSimple(model, context) {
      const lastUser = context.messages.findLastIndex((message) => message.role === "user");
      const prompt = JSON.stringify(context.messages[lastUser]);
      const edits = prompt.includes("edit files");
      const finished = !edits || context.messages.slice(lastUser + 1).some((message) => message.role === "toolResult");
      const text = edits ? "Edited the files" : "Nothing to change";
      const message = {
        role: "assistant",
        content: finished ? [{ type: "text", text }] : FILES.map((path, index) => ({
          type: "toolCall", id: "write-" + index, name: "write",
          arguments: { path, content: "line one\nline two\n" },
        })),
        api: model.api, provider: model.provider, model: model.id,
        usage: {
          input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: finished ? "stop" : "toolUse", timestamp: Date.now(),
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "start", partial: { ...message, content: [] } });
      if (finished) stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
      stream.push({ type: "done", reason: message.stopReason, message });
      return stream;
    },
  });
}
`;

const CHILDREN = 500;
const EVIDENCE = 80;
const SECTION = "ipc:pi-gui:get-turn-changes";

async function mainSummaries(userDataDir: string): Promise<LagSummaryRecord[]> {
  return (await readRecordings(userDataDir)).filter(
    (r): r is LagSummaryRecord => r.type === "summary" && r.process === "main",
  );
}

async function seedChildren(userDataDir: string, workspacePath: string): Promise<void> {
  const directory = join(userDataDir, "orchestration-children");
  await mkdir(directory, { recursive: true });
  const iso = "2026-01-01T00:00:00.000Z";
  for (let index = 0; index < CHILDREN; index += 1) {
    const id = "seed-child-" + index;
    const child = {
      id,
      parentWorkspaceId: workspacePath,
      parentSessionId: "seed-parent",
      childWorkspaceId: workspacePath,
      childSessionId: "seed-session-" + index,
      title: "Seed child " + index,
      goal: "seed goal",
      status: "complete",
      latestTranscript: "fixture",
      transcript: [],
      evidence: Array.from({ length: EVIDENCE }, (_, e) => ({
        id: "command:" + id + "-" + e,
        childThreadId: id,
        kind: "command",
        source: "command",
        status: "passed",
        title: "Command or tool run",
        detail: "Sent message to thread " + e + " ".repeat(200),
        toolName: "send_message_to_thread",
        command: "git status",
        parentSessionId: "seed-parent",
        childSessionId: "seed-session-" + index,
        createdAt: iso,
      })),
      createdAt: iso,
      updatedAt: iso,
    };
    await writeFile(join(directory, id + ".json"), JSON.stringify({ version: 1, child }) + "\n");
  }
}

test("a 50-file turn blocks main for less than 20 ms", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("turn-changes-main-block");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "turn-changes-test",
      defaultModel: "scripted",
      enabledModels: ["turn-changes-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await initGitRepo(workspacePath);
  await execFileAsync("git", ["config", "--local", "lifecycle.setup", "declined"], {
    cwd: workspacePath,
  });
  await writeProjectExtension(workspacePath, "turn-changes.ts", providerExtension);
  await commitAllInGitRepo(workspacePath, "Before turn changes");
  await seedChildren(userDataDir, workspacePath);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: { PI_GUI_LAG_PROBE: "1", PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "250" },
  });
  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    const loaded = await getMainChildRecords(harness);
    expect(loaded).toHaveLength(CHILDREN);
    expect(loaded.map((child) => child.evidence.length)).toEqual(Array(CHILDREN).fill(EVIDENCE));
    await window
      .locator(".sidebar")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await window.getByLabel("New thread prompt", { exact: true }).fill("edit files");
    await window.getByRole("button", { name: "Start thread", exact: true }).click();
    await expect(
      window
        .locator(".timeline-item--assistant .message__content")
        .filter({ hasText: "Edited the files" }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(window.getByTestId("turn-changes")).toContainText("Edited 50 files", {
      timeout: 30_000,
    });
    const finishedAt = Date.now();
    await expect
      .poll(async () => (await mainSummaries(userDataDir)).some((s) => s.at > finishedAt + 500), {
        timeout: 15_000,
      })
      .toBe(true);
    const summaries = await mainSummaries(userDataDir);
    const calls = summaries.reduce((n, s) => n + (s.sections[SECTION]?.calls ?? 0), 0);
    const total = summaries.reduce((n, s) => n + (s.sections[SECTION]?.total ?? 0), 0);
    expect(calls).toBeGreaterThan(0);
    expect(total).toBeLessThan(20);
  } finally {
    await harness.close();
  }
});
