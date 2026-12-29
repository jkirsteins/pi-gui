import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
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

const passed = [{ __typename: "CheckRun", name: "ci", status: "COMPLETED", conclusion: "SUCCESS" }];

const prJson = (number: number, repository: string, head: string, checks: unknown[] = passed) =>
  JSON.stringify({
    number,
    state: "OPEN",
    isDraft: false,
    mergeable: "MERGEABLE",
    headRefOid: head,
    url: `https://github.com/acme/${repository}/pull/${number}`,
    baseRefName: "jk",
    statusCheckRollup: checks,
  });

const lintFailed = (job: number) => [
  {
    __typename: "CheckRun",
    name: "lint",
    status: "COMPLETED",
    conclusion: "FAILURE",
    detailsUrl: `https://github.com/acme/tools/actions/runs/555/job/${job}`,
  },
];

// A fake `gh` that knows #21 and #22 of acme/widgets and #23 and #24 of acme/tools, all into jk,
// each ready with one passed check. The commits of #23 and #24 hold the base tip; those of #21 and
// #22 do not. With the flag file, #24 gets a new head with a failed "lint" run. With the
// `.vercel` flag file, #21 holds the base tip and its commit status "Vercel" failed.
export const fakeGh = (flagFile: string) => {
  const replies = (number: number, repository: string, head: string) => {
    const reply = prJson(number, repository, head);
    return { view: `echo '${reply}'`, graphql: `echo '${graphqlAnswer(reply)}'` };
  };
  const vercel = prJson(21, "widgets", "a-head", [
    { __typename: "StatusContext", context: "Vercel", state: "FAILURE" },
  ]);
  const a = replies(21, "widgets", "a-head");
  const flagged = (view: "view" | "graphql") => {
    const failed = view === "view" ? vercel : graphqlAnswer(vercel);
    return `if [ -f '${flagFile}.vercel' ]; then echo '${failed}'; else ${a[view]}; fi`;
  };
  const red = [1, 2].map((job) => prJson(24, "tools", "c-head2", lintFailed(job)));
  const d = replies(24, "tools", "c-head");
  const rerun = (view: "view" | "graphql") => {
    const [first, second] = red.map((reply) => (view === "view" ? reply : graphqlAnswer(reply)));
    return `if [ ! -f '${flagFile}' ]; then ${d[view]}; elif [ -f '${flagFile}.rerun' ]; then echo '${second}'; else echo '${first}'; fi`;
  };
  const b = replies(22, "widgets", "b-head");
  const c = replies(23, "tools", "c-head");
  return `#!/bin/sh
number=""
case "$*" in
  "pr list"*) echo '[]'; exit 0 ;;
  "api graphql"*)
    case "$*" in
      *"number=21"*) ${flagged("graphql")} ;;
      *"number=22"*) ${b.graphql} ;;
      *"number=23"*) ${c.graphql} ;;
      *"number=24"*) ${rerun("graphql")} ;;
      *) exit 1 ;;
    esac
    exit 0 ;;
  "api repos/"*"/branches/"*) echo tip1; exit 0 ;;
  "api repos/"*"/compare/"*)
    case "$*" in
      *"...c-head"*) echo 0 ;;
      *"...a-head"*) if [ -f '${flagFile}.vercel' ]; then echo 0; else echo 5; fi ;;
      *) echo 5 ;;
    esac
    exit 0 ;;
  "pr view 21"*) number=21 ;;
  "pr view 22"*) number=22 ;;
  "pr view 23"*) number=23 ;;
  "pr view 24"*) number=24 ;;
  "run rerun"*) touch '${flagFile}.rerun'; exit 0 ;;
  "pr view"*)
    case "$PWD" in *-a) number=21 ;; *-b) number=22 ;; *-c) number=23 ;; *-d) number=24 ;; esac ;;
esac
case "$number" in
  21) ${flagged("view")} ;;
  22) ${b.view} ;;
  23) ${c.view} ;;
  24) ${rerun("view")} ;;
  *) exit 1 ;;
esac
`;
};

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
  beforeAnswer?: () => Promise<void>,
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
  await beforeAnswer?.();
  await answerCard(window, "Merge, keep open", undefined, card);
  return task;
}

export const tickQueue = (harness: DesktopHarness) =>
  harness.electronApp.evaluate(async () => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: Record<string, () => Promise<void>> })
      .__PI_APP_TEST_HOOKS;
    await hooks?.tickMergeQueue?.();
  });
