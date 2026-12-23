import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import type { ScheduledTaskRecord } from "../../contracts/scheduled-tasks";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  runOrchestrationRuntimeTool,
  runScheduledTaskRuntimeTool,
  seedAgentDir,
  type DesktopHarness,
} from "./electron-app";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedOpenAiServer,
  type ScriptedReply,
} from "./scripted-openai-server";

/**
 * Shared setup for the specs that check a thread's work really stops: a scripted model
 * server, an agent dir pointed at it, and helpers to read threads and scheduled tasks.
 */

export function userMessages(request: ScriptedChatRequest): string[] {
  return request.messages.filter((message) => message.role === "user").map((m) => m.content);
}
export const firstUser = (request: ScriptedChatRequest) => userMessages(request)[0] ?? "";
export const endsWithToolResult = (request: ScriptedChatRequest) =>
  request.messages.at(-1)?.role === "tool";
/** Title requests carry no tools; every thread's agent run has the pi-gui thread tools. */
export const isTitleRequest = (request: ScriptedChatRequest) =>
  !request.toolNames.includes("send_message_to_thread");

/** A bash command that marks it started, then waits until the test creates `release`. */
export function blockingCommand(dir: string): string {
  const started = JSON.stringify(join(dir, "started"));
  const release = JSON.stringify(join(dir, "release"));
  return `touch ${started}; while [ ! -f ${release} ]; do sleep 0.1; done; echo released`;
}

export interface StopWorkRig {
  harness: DesktopHarness;
  window: Page;
  readonly server: ScriptedOpenAiServer;
  readonly workspacePath: string;
  readonly userDataDir: string;
  close(): Promise<void>;
}

export async function startStopWorkRig(options: {
  readonly workspacePath: string;
  readonly reply: (request: ScriptedChatRequest) => ScriptedReply | Promise<ScriptedReply>;
  readonly envOverrides?: Readonly<Record<string, string | undefined>>;
  /** Runs once the agent dir is written and before the app starts, e.g. to seed sessions. */
  readonly seed?: (agentDir: string) => Promise<void>;
  /** Further workspaces the app opens at start, after `workspacePath`. */
  readonly extraWorkspaces?: readonly string[];
  /** A user data folder to use instead of a new temporary one. */
  readonly userDataDir?: string;
}): Promise<StopWorkRig> {
  const server = await startScriptedOpenAiServer((request) =>
    isTitleRequest(request) ? { text: "Thread title" } : options.reply(request),
  );
  const userDataDir = options.userDataDir ?? (await makeUserDataDir());
  const agentDir = join(userDataDir, "agent");
  await mkdir(agentDir, { recursive: true });
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["scripted-test/scripted"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      enabledModels: ["scripted-test/scripted"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: server.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          // Pi then names the session on every request, so a test can tell whose request it is.
          models: [
            {
              id: "scripted",
              compat: { sendSessionAffinityHeaders: true, sessionAffinityFormat: "openrouter" },
            },
          ],
        },
      },
    }),
  );
  await options.seed?.(agentDir);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [options.workspacePath, ...(options.extraWorkspaces ?? [])],
    scrubProviderEnv: true,
    testMode: "background",
    ...(options.envOverrides ? { envOverrides: options.envOverrides } : {}),
  });
  const window = await harness.firstWindow();
  return {
    harness,
    window,
    server,
    workspacePath: options.workspacePath,
    userDataDir,
    async close() {
      await harness.close();
      await server.close();
    },
  };
}

export async function selectedRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

export function createChild(
  harness: DesktopHarness,
  parent: SessionRef,
  prompt: string,
  toolCallId = `create-child-${Date.now()}`,
) {
  return runOrchestrationRuntimeTool(harness, {
    toolName: "create_child_thread",
    toolCallId,
    sessionRef: parent,
    params: { prompt },
  });
}

/** The child of `parent` whose session id the create call returned. */
export async function childOf(
  window: Page,
  parent: SessionRef,
  childSessionId: string,
): Promise<OrchestrationChildThread> {
  let found: OrchestrationChildThread | undefined;
  await expect
    .poll(async () => {
      const state = await getDesktopState(window);
      found = state.orchestrationChildren.find(
        (child) =>
          child.parentSessionId === parent.sessionId && child.childSessionId === childSessionId,
      );
      return Boolean(found);
    })
    .toBe(true);
  return found!;
}

export const childRef = (child: OrchestrationChildThread): SessionRef => ({
  workspaceId: child.childWorkspaceId,
  sessionId: child.childSessionId,
});

export async function sessionOf(window: Page, ref: SessionRef) {
  const state = await getDesktopState(window);
  return state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)
    ?.sessions.find((session) => session.id === ref.sessionId);
}

export async function scheduledTask(
  window: Page,
  id: string,
): Promise<ScheduledTaskRecord | undefined> {
  const state = await getDesktopState(window);
  return state.scheduledTasks.find((task) => task.id === id);
}

/** Creates an every-10-minutes wake-up for `ref`, made from inside that thread. */
export async function createWakeUp(
  harness: DesktopHarness,
  ref: SessionRef,
  title = "Wake up",
): Promise<string> {
  const result = await runScheduledTaskRuntimeTool(harness, {
    toolName: "create_scheduled_task",
    sessionRef: ref,
    params: {
      title,
      instruction: "Check the pull request.",
      repeat: "interval",
      every_minutes: 10,
      session_id: "current",
    },
  });
  const taskId = result.details?.taskId;
  if (typeof taskId !== "string") throw new Error(JSON.stringify(result.details));
  return taskId;
}

/** Archives a thread the way the user does, from its sidebar row. */
export async function archiveFromSidebar(window: Page, title: string): Promise<void> {
  const row = window.locator(".session-list .session-row").filter({ hasText: title }).first();
  await row.hover();
  window.once("dialog", (dialog) => void dialog.accept());
  await row.getByLabel(`Archive ${title}`).click();
}

const runGit = promisify(execFile);

/**
 * A linked worktree of a fresh git repo that holds a lifecycle task at `stage`, so the app's
 * built-in lifecycle plugin gives a thread there the task tools. Open the returned path.
 */
export async function makeLifecycleTaskWorktree(name: string, stage = "build"): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await runGit("git", ["add", "."], { cwd: repo });
  await runGit("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await runGit("git", ["worktree", "add", "-b", `pi/${name}`, worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage, taskName: "Lag workload task", change: "lag-workload-task" }),
  );
  return worktree;
}
