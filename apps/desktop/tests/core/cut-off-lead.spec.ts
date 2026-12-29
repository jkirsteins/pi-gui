import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  openNewThread,
  seedAgentDir,
  waitForWorkspaceByPath,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";

const run = promisify(execFile);
const NOTICE = "The app stopped while this thread was working";

// A request whose context holds "start hang" never ends, until the notice or "say barrier" follows.
const providerSource = (logDir: string) => String.raw`
import { appendFileSync } from "node:fs";
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function scriptedProvider(pi) {
  pi.registerProvider("cut-off-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "cut-off-test",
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
      const all = JSON.stringify(context.messages);
      const last = context.messages[context.messages.length - 1];
      const told = all.includes(${JSON.stringify(NOTICE)});
      const barrier = all.includes("say barrier");
      appendFileSync(${JSON.stringify(logDir)} + "/requests.jsonl", JSON.stringify({
        lead: all.includes("lead start hang"),
        told,
        barrier,
        lastRole: last.role,
        last: JSON.stringify(last.content),
      }) + "\n");
      const text = barrier ? "said: barrier" : "Done.";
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
      if (all.includes("start hang") && !told && !barrier) return stream;
      stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
      stream.push({ type: "done", reason: "stop", message });
      return stream;
    },
  });
}
`;

interface Request {
  readonly lead: boolean;
  readonly told: boolean;
  readonly barrier: boolean;
  readonly lastRole: string;
  readonly last: string;
}

async function setup() {
  const userDataDir = await makeUserDataDir();
  const logDir = await makeUserDataDir("cut-off-log-");
  const agentDir = join(userDataDir, "agent");
  const project = await makeGitWorkspace("cut-off-lead");
  await writeProjectExtension(project, "a-provider.ts", providerSource(logDir));
  await mkdir(join(project, "openspec"), { recursive: true });
  await writeFile(join(project, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: project });
  await run("git", ["commit", "-m", "Add project files"], { cwd: project });
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "cut-off-test",
      defaultModel: "scripted",
      enabledModels: ["cut-off-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [project],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const requests = async (): Promise<Request[]> => {
    try {
      return (await readFile(join(logDir, "requests.jsonl"), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Request);
    } catch {
      return [];
    }
  };
  const runningInCatalog = async (): Promise<number> => {
    try {
      const parsed = JSON.parse(await readFile(join(userDataDir, "catalogs.json"), "utf8")) as {
        sessions?: { status?: string }[];
      };
      return (parsed.sessions ?? []).filter((entry) => entry.status === "running").length;
    } catch {
      return 0;
    }
  };
  return { launch, project, requests, runningInCatalog };
}

async function killApp(harness: DesktopHarness): Promise<void> {
  const pid = harness.electronApp.process().pid;
  if (!pid) throw new Error("the app has no process id");
  process.kill(-pid, "SIGKILL");
  await expect
    .poll(() => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    })
    .toBe(false);
}

async function startThread(window: Page, where: "Worktree" | "Local", prompt: string) {
  await openNewThread(window);
  await window.getByRole("button", { name: where, exact: true }).click();
  await window.getByLabel("New thread prompt").fill(prompt);
  const start = window.getByRole("button", { name: "Start thread" });
  await expect(start).toBeEnabled({ timeout: 15_000 });
  await start.click();
  await expect(window.getByTestId("composer")).toBeVisible({ timeout: 60_000 });
  const state = await getDesktopState(window);
  return state.selectedSessionId;
}

const openThread = (window: Page, sessionId: string) =>
  window.locator(`.session-row[data-session-id="${sessionId}"]`).click();

async function leadContinuesAfter(stop: (harness: DesktopHarness) => Promise<void>) {
  const { launch, project, requests, runningInCatalog } = await setup();

  const first = await launch();
  let noted = 0;
  let leadId = "";
  let localId = "";
  try {
    const window = await first.firstWindow();
    await waitForWorkspaceByPath(window, project);
    leadId = await startThread(window, "Worktree", "lead start hang");
    await expect(
      window.getByTestId("timeline-custom-message").filter({ hasText: "role Lead" }),
    ).toHaveCount(1, { timeout: 60_000 });
    localId = await startThread(window, "Local", "local start hang");
    await expect
      .poll(async () => (await requests()).map((entry) => entry.lead).sort())
      .toEqual([false, true]);
    await expect.poll(runningInCatalog).toBe(2);
    noted = (await requests()).length;
    await stop(first);
  } catch (error) {
    await first.close().catch(() => {});
    throw error;
  }

  const second = await launch();
  try {
    const window = await second.firstWindow();
    const since = async () =>
      (await requests()).slice(noted).filter((entry) => entry.told || entry.barrier);
    await expect.poll(since, { timeout: 60_000 }).toHaveLength(1);
    const [notice] = await since();
    expect(notice).toMatchObject({ lead: true, told: true, barrier: false, lastRole: "user" });
    expect(notice!.last).toContain(NOTICE);
    expect(notice!.last).toContain("set_stage");

    await openThread(window, leadId);
    const transcript = window.getByTestId("transcript");
    const noticeRow = transcript.getByTestId("thread-message-row");
    await expect(noticeRow).toHaveCount(1);
    await expect(noticeRow.getByTestId("message-project-origin")).toHaveText("From the app");
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Done." }),
    ).toBeVisible({ timeout: 60_000 });

    await openThread(window, localId);
    await expect(transcript.getByTestId("thread-message-row")).toHaveCount(0);
    const composer = window.getByTestId("composer");
    await composer.click();
    await composer.fill("say barrier");
    await composer.press("Enter");
    await expect(window.getByText("said: barrier")).toBeVisible({ timeout: 60_000 });
    expect(await since()).toMatchObject([
      { lead: true, told: true, barrier: false },
      { lead: false, told: false, barrier: true },
    ]);
  } finally {
    await second.close();
  }
}

test("a lifecycle lead cut off by a kill of the app continues after launch, and a Freeform thread does not", async () => {
  test.setTimeout(300_000);
  await leadContinuesAfter(killApp);
});

test("a lifecycle lead cut off by a quit of the app continues after launch, and a Freeform thread does not", async () => {
  test.setTimeout(300_000);
  await leadContinuesAfter((harness) => harness.close());
});
