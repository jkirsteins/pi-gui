import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { ChildThreadLink } from "../../contracts/desktop-state";
import {
  getDesktopState,
  getSelectedTranscript,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import type { ScriptedChatRequest, ScriptedReply } from "../helpers/scripted-openai-server";
import {
  childOf,
  childRef,
  createChild,
  firstUser,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const LEAD_PROMPT = "Lead this task.";
const IMPLEMENTER = (task: string, extra = "Say hello.") =>
  `Role: implementer | Effort: low | Task: ${task}\n${extra}`;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The newest run of consecutive user messages, and the tool results that follow it. */
function latestTurn(request: ScriptedChatRequest): { users: string; toolResults: string[] } {
  let end = request.messages.length;
  while (end > 0 && request.messages[end - 1]!.role !== "user") end -= 1;
  let start = end;
  while (start > 0 && request.messages[start - 1]!.role === "user") start -= 1;
  return {
    users: request.messages
      .slice(start, end)
      .map((message) => message.content)
      .join("\n"),
    toolResults: request.messages
      .slice(end)
      .filter((message) => message.role === "tool")
      .map((message) => message.content),
  };
}
const isLeadRequest = (request: ScriptedChatRequest) => userMessages(request).includes(LEAD_PROMPT);

interface Script {
  /** The lead calls these tools when a composer message holds the marker. */
  readonly actions?: Readonly<Record<string, { tool: string; args: Record<string, unknown> }>>;
  /** First look at a request of a child thread. */
  readonly child?: (request: ScriptedChatRequest) => ScriptedReply | undefined;
  /** First look at a request of the lead. */
  readonly lead?: (request: ScriptedChatRequest) => ScriptedReply | undefined;
  /** Gets the text of every tool result the lead sees. */
  readonly toolResults?: string[];
}

function makeReply(script: Script) {
  return (request: ScriptedChatRequest): ScriptedReply => {
    if (!isLeadRequest(request)) {
      return script.child?.(request) ?? { text: "Hello from child" };
    }
    const scripted = script.lead?.(request);
    if (scripted) return scripted;
    const turn = latestTurn(request);
    const marker = Object.keys(script.actions ?? {}).find((name) => turn.users.includes(name));
    if (marker) {
      if (turn.toolResults.length === 0) return script.actions![marker]!;
      script.toolResults?.push(turn.toolResults.at(-1)!);
      return { text: `Did ${marker}` };
    }
    return { text: "Lead ok" };
  };
}

/** A git repository whose worktree holds a lifecycle task in `state`, with a pushed branch. */
async function taskRepo(
  name: string,
  state: Record<string, unknown>,
  options: { readonly reviewLog?: boolean } = {},
): Promise<string> {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  await run("git", ["init", "--bare", `${repo}-remote.git`]);
  await run("git", ["remote", "add", "origin", `${repo}-remote.git`], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "pi/task", worktree], { cwd: repo });
  await run("git", ["push", "-u", "origin", "pi/task"], { cwd: worktree });
  const dir = join(worktree, ".pi-gui", "bundled-plugins", "lifecycle");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "state.json"), JSON.stringify(state));
  if (options.reviewLog) await writeFile(join(dir, "review-log.md"), "- [x] BLOCKING: done\n");
  return worktree;
}

async function fakeGh(): Promise<string> {
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "pr list"*) echo '[{"number":31,"state":"OPEN"}]' ;;`,
      `  *) echo '{"number":31,"state":"OPEN","isDraft":false,"url":"https://example.invalid/pr/31","mergeable":"UNKNOWN","statusCheckRollup":[]}' ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  return bin;
}

async function startLead(
  workspacePath: string,
  script: Script,
): Promise<{ rig: StopWorkRig; lead: SessionRef }> {
  const bin = await fakeGh();
  const rig = await startStopWorkRig({
    workspacePath,
    reply: makeReply(script),
    envOverrides: {
      PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
      PI_APP_TEST_EXACT_PATH: "1",
    },
  });
  await waitForWorkspaceByPath(rig.window, workspacePath);
  await startThreadFromSurface(rig.window, { prompt: LEAD_PROMPT });
  await expect(
    rig.window
      .locator(".timeline-item--assistant .message__content")
      .filter({ hasText: "Lead ok" }),
  ).toBeVisible({ timeout: 30_000 });
  return { rig, lead: await selectedRef(rig.window) };
}

async function select(rig: StopWorkRig, ref: SessionRef): Promise<void> {
  await rig.window.evaluate(async (target) => {
    await globalThis.window.piApp?.selectSession(target);
  }, ref);
}

async function say(rig: StopWorkRig, lead: SessionRef, text: string): Promise<void> {
  await select(rig, lead);
  await rig.window.getByTestId("composer").fill(text);
  await rig.window.keyboard.press("Enter");
}

interface Notice {
  readonly text: string;
  readonly createdAt: string;
}

async function notices(rig: StopWorkRig, lead: SessionRef): Promise<Notice[]> {
  await select(rig, lead);
  const record = await getSelectedTranscript(rig.window);
  return (record?.transcript ?? []).flatMap((item) =>
    item.kind === "custom" && item.threadMessage?.kind === "run-ended"
      ? [{ text: item.text, createdAt: item.createdAt }]
      : [],
  );
}

const noticeWith = async (rig: StopWorkRig, lead: SessionRef, fragment: string) =>
  (await notices(rig, lead)).find((notice) => notice.text.includes(fragment));

/** The session of a child thread that started with a prompt beginning `prompt`. */
async function childStartingWith(rig: StopWorkRig, prompt: string): Promise<SessionRef> {
  let sessionId: string | undefined;
  await expect
    .poll(() => {
      sessionId = rig.server.requests.find(
        (request) =>
          !isLeadRequest(request) &&
          firstUser(request).startsWith(prompt) &&
          request.toolNames.includes("send_message_to_thread"),
      )?.sessionId;
      return sessionId;
    })
    .toBeTruthy();
  const state = await getDesktopState(rig.window);
  const workspace = state.workspaces.find((entry) =>
    entry.sessions.some((session) => session.id === sessionId),
  );
  return { workspaceId: workspace!.id, sessionId: sessionId! };
}

/** Session ids are UUIDv7: the first 48 bits are the creation time in milliseconds. */
const createdAtOf = (sessionId: string) => parseInt(sessionId.replaceAll("-", "").slice(0, 12), 16);

const archivedAt = async (rig: StopWorkRig, ref: SessionRef) =>
  (await sessionOf(rig.window, ref))?.archivedAt;

function workersFile(worktree: string): string {
  return join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "workers.json");
}

async function recordWorkers(
  worktree: string,
  workers: Record<string, ChildThreadLink>,
): Promise<void> {
  await writeFile(
    workersFile(worktree),
    JSON.stringify(
      Object.fromEntries(
        Object.entries(workers).map(([role, child]) => [
          role,
          {
            sessionId: child.childSessionId,
            threadId: child.id,
            createdAt: new Date().toISOString(),
          },
        ]),
      ),
    ),
  );
}

const recordedWorkers = (worktree: string) =>
  JSON.parse(readFileSync(workersFile(worktree), "utf8")) as Record<string, { sessionId: string }>;

async function waitForNotices(rig: StopWorkRig, lead: SessionRef, count: number) {
  await expect.poll(async () => (await notices(rig, lead)).length, { timeout: 30_000 }).toBe(count);
}

test("a helper is archived once its report reaches the lead and a worker is not", async () => {
  test.setTimeout(150_000);
  const release = deferred();
  const worktree = await taskRepo("auto-archive-helper", {
    stage: "build",
    taskName: "Helper task",
    change: "helper-task",
  });
  const { rig, lead } = await startLead(worktree, {
    actions: {
      "DO HELPER": { tool: "create_child_thread", args: { prompt: "Research R1" } },
      "DO WORKER": { tool: "create_child_thread", args: { prompt: IMPLEMENTER("Helper task") } },
    },
    child: (request) =>
      firstUser(request).startsWith("Research R1") ? { text: "Helper findings 4F" } : undefined,
    lead: (request) =>
      latestTurn(request).users.includes("Helper findings 4F")
        ? { stream: ["Noted the findings."], intervalMs: 10, finish: release.promise }
        : undefined,
  });
  try {
    await say(rig, lead, "DO HELPER");
    const helper = await childStartingWith(rig, "Research R1");
    await expect
      .poll(async () => (await noticeWith(rig, lead, "Helper findings 4F"))?.text, {
        timeout: 30_000,
      })
      .toContain("Helper findings 4F");
    await expect.poll(() => archivedAt(rig, helper), { timeout: 15_000 }).toBeTruthy();

    release.resolve();
    await expect
      .poll(async () => (await getDesktopState(rig.window)).workspaces.length)
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.status, { timeout: 30_000 })
      .toBe("idle");
    await say(rig, lead, "DO WORKER");
    await expect.poll(async () => (await notices(rig, lead)).length, { timeout: 30_000 }).toBe(2);
    const worker = await childStartingWith(rig, "Role: implementer");
    await rig.window.waitForTimeout(5_000);
    expect(await archivedAt(rig, worker)).toBeUndefined();
  } finally {
    release.resolve();
    await rig.close();
  }
});

test("a failed or stopped helper is archived after its notice", async () => {
  test.setTimeout(150_000);
  const worktree = await taskRepo("auto-archive-failed", {
    stage: "build",
    taskName: "Helper task",
    change: "helper-task",
  });
  const { rig, lead } = await startLead(worktree, {
    actions: {
      "DO FAIL": { tool: "create_child_thread", args: { prompt: "Research F1" } },
      "DO STOP": { tool: "create_child_thread", args: { prompt: "Research S1" } },
    },
    child: (request) => {
      if (firstUser(request).startsWith("Research S1")) return { hang: true };
      if (firstUser(request).startsWith("Research F1")) {
        return request.messages.at(-1)?.role === "tool"
          ? { status: 400, error: "Scripted failure F1" }
          : { tool: "list_threads", args: {} };
      }
      return undefined;
    },
  });
  try {
    await say(rig, lead, "DO FAIL");
    const failed = await childStartingWith(rig, "Research F1");
    await expect
      .poll(async () => (await noticeWith(rig, lead, "Status: failed"))?.text, { timeout: 30_000 })
      .toBeTruthy();
    await expect.poll(() => archivedAt(rig, failed), { timeout: 15_000 }).toBeTruthy();
    const failedNotice = (await noticeWith(rig, lead, "Status: failed"))!;
    expect(Date.parse((await archivedAt(rig, failed))!)).toBeGreaterThanOrEqual(
      Date.parse(failedNotice.createdAt),
    );

    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.status, { timeout: 30_000 })
      .toBe("idle");
    await say(rig, lead, "DO STOP");
    const stopped = await childStartingWith(rig, "Research S1");
    await expect.poll(() => rig.server.pendingRequestCount()).toBeGreaterThan(0);
    await select(rig, stopped);
    await rig.window.getByRole("button", { name: "Stop run" }).click();
    await expect
      .poll(async () => (await noticeWith(rig, lead, "Status: stopped"))?.text, {
        timeout: 30_000,
      })
      .toBeTruthy();
    await expect.poll(() => archivedAt(rig, stopped), { timeout: 15_000 }).toBeTruthy();
    const stoppedNotice = (await noticeWith(rig, lead, "Status: stopped"))!;
    expect(Date.parse((await archivedAt(rig, stopped))!)).toBeGreaterThanOrEqual(
      Date.parse(stoppedNotice.createdAt),
    );
  } finally {
    await rig.close();
  }
});

test("a child outside a lifecycle task is not archived after it reports", async () => {
  test.setTimeout(120_000);
  const repo = await makeGitWorkspace("auto-archive-plain");
  const { rig, lead } = await startLead(repo, {
    actions: { "DO PLAIN": { tool: "create_child_thread", args: { prompt: "Research R2" } } },
    child: (request) =>
      firstUser(request).startsWith("Research R2") ? { text: "Plain reply 2P" } : undefined,
  });
  try {
    await say(rig, lead, "DO PLAIN");
    const plain = await childStartingWith(rig, "Research R2");
    await expect
      .poll(async () => (await noticeWith(rig, lead, "Plain reply 2P"))?.text, { timeout: 30_000 })
      .toBeTruthy();
    await rig.window.waitForTimeout(5_000);
    expect(await archivedAt(rig, plain)).toBeUndefined();
  } finally {
    await rig.close();
  }
});

test("entering Merge archives the designer and the reviewer and keeps the implementer and the babysitter", async () => {
  test.setTimeout(180_000);
  const worktree = await taskRepo(
    "auto-archive-merge",
    { stage: "review", taskName: "Merge task", kind: "plan" },
    { reviewLog: true },
  );
  const toolResults: string[] = [];
  const { rig, lead } = await startLead(worktree, {
    toolResults,
    actions: {
      "DO MONITOR": { tool: "set_stage", args: { stage: "monitor", summary: "Merged soon." } },
      "DO DESIGNER": {
        tool: "create_child_thread",
        args: { prompt: "Role: designer | Effort: low | Task: Merge task\nSay hello." },
      },
    },
  });
  try {
    const roles = ["designer", "implementer", "reviewer", "babysitter"] as const;
    const children: Record<string, ChildThreadLink> = {};
    for (const role of roles) {
      const created = await createChild(
        rig.harness,
        lead,
        `Role: ${role} | Effort: low | Task: Merge task\nSay hello.`,
        `create-${role}`,
      );
      children[role] = await childOf(rig.window, lead, String(created.details?.childSessionId));
    }
    await waitForNotices(rig, lead, 4);
    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.status, { timeout: 30_000 })
      .toBe("idle");
    await recordWorkers(worktree, children);

    await say(rig, lead, "DO MONITOR");
    await expect.poll(() => toolResults.length, { timeout: 30_000 }).toBe(1);
    expect(toolResults[0]).toContain("Stage is now monitor");
    await expect
      .poll(async () => archivedAt(rig, childRef(children.designer!)), { timeout: 10_000 })
      .toBeTruthy();
    await expect
      .poll(async () => archivedAt(rig, childRef(children.reviewer!)), { timeout: 10_000 })
      .toBeTruthy();
    expect(await archivedAt(rig, childRef(children.implementer!))).toBeUndefined();
    expect(await archivedAt(rig, childRef(children.babysitter!))).toBeUndefined();
    expect(Object.keys(recordedWorkers(worktree)).sort()).toEqual(["babysitter", "implementer"]);

    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.status, { timeout: 30_000 })
      .toBe("idle");
    const before = (await getDesktopState(rig.window)).childThreadLinks.length;
    await say(rig, lead, "DO DESIGNER");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).childThreadLinks.length, {
        timeout: 30_000,
      })
      .toBe(before + 1);
  } finally {
    await rig.close();
  }
});

test("a fix round archives the idle implementer and starts a fresh one", async () => {
  test.setTimeout(150_000);
  const worktree = await taskRepo("auto-archive-fix", {
    stage: "review",
    taskName: "Fix task",
    change: "fix-task",
  });
  const toolResults: string[] = [];
  const { rig, lead } = await startLead(worktree, {
    toolResults,
    actions: {
      "DO FIX": {
        tool: "create_child_thread",
        args: { prompt: IMPLEMENTER("Fix task", "Review fix round 1.").replace("low", "medium") },
      },
    },
  });
  try {
    const created = await createChild(rig.harness, lead, IMPLEMENTER("Fix task"), "create-old");
    const old = await childOf(rig.window, lead, String(created.details?.childSessionId));
    await waitForNotices(rig, lead, 1);
    await expect
      .poll(async () => (await sessionOf(rig.window, lead))?.status, { timeout: 30_000 })
      .toBe("idle");
    await recordWorkers(worktree, { implementer: old });

    await say(rig, lead, "DO FIX");
    await expect.poll(() => toolResults.length, { timeout: 30_000 }).toBe(1);
    expect(toolResults[0]).toContain("Created child thread");
    const state = await getDesktopState(rig.window);
    const fresh = state.childThreadLinks.find(
      (child) => child.parentSessionId === lead.sessionId && child.id !== old.id,
    )!;
    expect(fresh).toBeTruthy();
    const oldArchivedAt = await archivedAt(rig, childRef(old));
    expect(oldArchivedAt).toBeTruthy();
    expect(Date.parse(oldArchivedAt!)).toBeLessThanOrEqual(createdAtOf(fresh.childSessionId));
    await expect
      .poll(() => recordedWorkers(worktree).implementer?.sessionId)
      .toBe(fresh.childSessionId);
    const implementerSessions = new Set(
      rig.server.requests
        .filter(
          (request) =>
            !isLeadRequest(request) && firstUser(request).startsWith("Role: implementer"),
        )
        .map((request) => request.sessionId),
    );
    const open = state.workspaces
      .flatMap((workspace) => workspace.sessions)
      .filter((session) => implementerSessions.has(session.id) && !session.archivedAt);
    expect(open.map((session) => session.id)).toEqual([fresh.childSessionId]);
  } finally {
    await rig.close();
  }
});

test("a fix round is refused while the implementer is still working", async () => {
  test.setTimeout(150_000);
  const worktree = await taskRepo("auto-archive-busy", {
    stage: "review",
    taskName: "Fix task",
    change: "fix-task",
  });
  const toolResults: string[] = [];
  const { rig, lead } = await startLead(worktree, {
    toolResults,
    actions: {
      "DO FIX": {
        tool: "create_child_thread",
        args: { prompt: IMPLEMENTER("Fix task", "Review fix round 1.") },
      },
    },
    child: (request) =>
      firstUser(request).startsWith("Role: implementer") ? { hang: true } : undefined,
  });
  try {
    const created = await createChild(rig.harness, lead, IMPLEMENTER("Fix task"), "create-busy");
    const old = await childOf(rig.window, lead, String(created.details?.childSessionId));
    await expect.poll(() => rig.server.pendingRequestCount()).toBeGreaterThan(0);
    await recordWorkers(worktree, { implementer: old });

    await say(rig, lead, "DO FIX");
    await expect.poll(() => toolResults.length, { timeout: 30_000 }).toBe(1);
    expect(toolResults[0]).toContain(old.childSessionId);
    expect(toolResults[0]).toContain("Wait for its report");
    const state = await getDesktopState(rig.window);
    expect(
      state.childThreadLinks.filter((child) => child.parentSessionId === lead.sessionId),
    ).toHaveLength(1);
    expect((await sessionOf(rig.window, childRef(old)))?.status).toBe("running");
    expect(await archivedAt(rig, childRef(old))).toBeUndefined();
    expect(recordedWorkers(worktree).implementer?.sessionId).toBe(old.childSessionId);
  } finally {
    await rig.close();
  }
});
