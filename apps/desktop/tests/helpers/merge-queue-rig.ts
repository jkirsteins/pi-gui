import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import {
  type DesktopHarness,
  getDesktopState,
  makeGitWorkspace,
  startThreadFromSurface,
  writeProjectExtension,
} from "./electron-app";
import { answerCard } from "./question-cards";

const run = promisify(execFile);

// Only model streaming is scripted; the app's built-in lifecycle plugin runs in each thread.
export const providerSource = String.raw`
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

let replies = 0;

export default function scriptedProvider(pi) {
  pi.registerProvider("merge-queue-test", {
    baseUrl: "http://127.0.0.1:9/never-contact",
    apiKey: "LOCAL_TEST_CANARY",
    api: "merge-queue-test",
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

// A fake `gh` that knows #21 and #22 of acme/widgets and #23 and #24 of acme/tools, all into jk,
// each ready with one passed check. The commits of #23 and #24 hold the base tip; those of #21 and
// #22 do not. With the flag file, #24 gets a new head with a failed "lint" run.
export const fakeGh = (flagFile: string) => String.raw`#!/bin/sh
number=""
case "$*" in
  "pr list"*) echo '[]'; exit 0 ;;
  "api repos/"*"/branches/"*) echo tip1; exit 0 ;;
  "api repos/"*"/compare/"*)
    case "$*" in *"...c-head"*) echo 0 ;; *) echo 5 ;; esac
    exit 0 ;;
  "pr view 21"*) number=21 ;;
  "pr view 22"*) number=22 ;;
  "pr view 23"*) number=23 ;;
  "pr view 24"*) number=24 ;;
  "run rerun"*) touch '${flagFile}.rerun'; exit 0 ;;
  "pr view"*)
    case "$PWD" in *-a) number=21 ;; *-b) number=22 ;; *-c) number=23 ;; *-d) number=24 ;; esac ;;
esac
check='[{"__typename":"CheckRun","name":"ci","status":"COMPLETED","conclusion":"SUCCESS"}]'
case "$number" in
  21) echo '{"number":21,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"a-head","url":"https://github.com/acme/widgets/pull/21","baseRefName":"jk","statusCheckRollup":'"$check"'}' ;;
  22) echo '{"number":22,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"b-head","url":"https://github.com/acme/widgets/pull/22","baseRefName":"jk","statusCheckRollup":'"$check"'}' ;;
  23) echo '{"number":23,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"c-head","url":"https://github.com/acme/tools/pull/23","baseRefName":"jk","statusCheckRollup":'"$check"'}' ;;
  24)
    job=1
    [ -f '${flagFile}.rerun' ] && job=2
    if [ -f '${flagFile}' ]; then
      echo '{"number":24,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"c-head2","url":"https://github.com/acme/tools/pull/24","baseRefName":"jk","statusCheckRollup":[{"__typename":"CheckRun","name":"lint","status":"COMPLETED","conclusion":"FAILURE","detailsUrl":"https://github.com/acme/tools/actions/runs/555/job/'"$job"'"}]}'
    else
      echo '{"number":24,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"c-head","url":"https://github.com/acme/tools/pull/24","baseRefName":"jk","statusCheckRollup":'"$check"'}'
    fi ;;
  *) exit 1 ;;
esac
`;

export interface Task {
  readonly name: string;
  readonly path: string;
  readonly pr: number;
  readonly ref: { workspaceId: string; sessionId: string };
  readonly stateFile: string;
}

export async function makeTaskWorktree(
  repo: string,
  suffix: string,
  name: string,
): Promise<string> {
  const worktree = `${repo}-${suffix}`;
  await run("git", ["worktree", "add", "-b", `task-${suffix}`, worktree], { cwd: repo });
  const dir = join(worktree, ".pi-gui", "bundled-plugins", "lifecycle");
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, "state.json"),
    JSON.stringify({ stage: "monitor", taskName: name, change: `change-${suffix}` }),
  );
  await writeProjectExtension(worktree, "a-provider.ts", providerSource);
  return worktree;
}

export async function makeProject(name: string): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  return repo;
}

/** Starts a lead in the task's worktree and answers its merge card with "Merge, keep open". */
export async function startAndMerge(
  window: Page,
  worktreePath: string,
  name: string,
  pr: number,
): Promise<Task> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.path === worktreePath)!;
  await startThreadFromSurface(window, {
    prompt: `Status of ${name}`,
    workspaceName: workspace.name,
  });
  const card = window.getByRole("region", { name: `PR #${pr} is ready. Merge it?` });
  await expect(card).toBeVisible({ timeout: 30_000 });
  const selected = await getDesktopState(window);
  const task: Task = {
    name,
    path: worktreePath,
    pr,
    ref: { workspaceId: selected.selectedWorkspaceId, sessionId: selected.selectedSessionId },
    stateFile: join(worktreePath, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
  };
  await answerCard(window, "Merge, keep open", undefined, card);
  return task;
}

export const tickQueue = (harness: DesktopHarness) =>
  harness.electronApp.evaluate(async () => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: Record<string, () => Promise<void>> })
      .__PI_APP_TEST_HOOKS;
    await hooks?.tickMergeQueue?.();
  });
