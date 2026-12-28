import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import {
  getDesktopState,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  childOf,
  childRef,
  createChild,
  selectedRef,
  startStopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const MOVE_TO_DONE = "MOVE TO DONE";
const QUESTION = "PR #21 merged. Mark Finished task done?";

/** The lead calls set_stage when told to; its reply after the result waits for `held`. */
function replyHolding(held: Promise<void>) {
  return (request: ScriptedChatRequest) => {
    const lastUser = request.messages.map((message) => message.role).lastIndexOf("user");
    if (request.messages[lastUser]?.content.includes(MOVE_TO_DONE)) {
      const afterIt = request.messages.slice(lastUser + 1).filter((m) => m.role === "tool");
      return afterIt.length === 0
        ? { tool: "set_stage", args: { stage: "done", summary: "Ships it." } }
        : held.then(() => ({ text: "Task is done" }));
    }
    return { text: "Lead ok" };
  };
}

const sessionsOf = async (window: Page) =>
  (await getDesktopState(window)).workspaces.flatMap((workspace) => workspace.sessions);

/** A lead's task in monitor whose pull request a fake `gh` reports as merged. */
async function mergedTask(name: string) {
  const repo = await makeGitWorkspace(name);
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "pi/ship", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "monitor", taskName: "Finished task", change: "finished-task" }),
  );
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "pr list"*) echo '[{"number":21,"state":"MERGED"}]' ;;`,
      `  "api graphql"*) echo '${graphqlAnswer('{"number":21,"state":"MERGED","isDraft":false,"mergeable":"UNKNOWN","statusCheckRollup":[]}')}' ;;`,
      `  *) echo '{"number":21,"state":"MERGED","isDraft":false,"mergeable":"UNKNOWN","statusCheckRollup":[]}' ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  const envOverrides = {
    PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
    PI_APP_TEST_EXACT_PATH: "1",
  };
  return { worktree, envOverrides };
}

/** A finished task: a lead with a worker, and "Done and archive" ticked while the lead's last reply is held. */
async function doneAndArchiveWithHeldReply(held: Promise<void>, name: string) {
  const { worktree, envOverrides } = await mergedTask(name);
  const rig = await startStopWorkRig({
    workspacePath: worktree,
    reply: replyHolding(held),
    envOverrides,
  });
  try {
    const { window, harness } = rig;
    await waitForWorkspaceByPath(window, worktree);
    await startThreadFromSurface(window, { prompt: "Lead this task." });
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Lead ok" }),
    ).toBeVisible({ timeout: 30_000 });
    const lead = await selectedRef(window);
    const created = await createChild(
      harness,
      lead,
      "Role: implementer | Effort: low | Task: Finished task\nSay hello.",
    );
    const worker = childRef(await childOf(window, lead, String(created.details?.childSessionId)));
    await expect
      .poll(async () => (await sessionsOf(window)).find((s) => s.id === worker.sessionId)?.status)
      .toBe("idle");

    await window.getByTestId("composer").fill(MOVE_TO_DONE);
    await window.keyboard.press("Enter");
    const card = window.getByRole("region", { name: QUESTION });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await answerCard(window, "Done and archive", undefined, card);
    return { rig, lead, worker };
  } catch (error) {
    await rig.close();
    throw error;
  }
}

test("done and archive archives the lead and its workers and shows New thread", async () => {
  test.setTimeout(150_000);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const { rig, lead, worker } = await doneAndArchiveWithHeldReply(held, "archive-finished-task");
  try {
    const { window } = rig;
    const leadRow = window.locator(`.session-row[data-session-id="${lead.sessionId}"]`);
    const leadOf = async () => (await sessionsOf(window)).find((s) => s.id === lead.sessionId);
    await expect.poll(async () => (await leadOf())?.archivePending, { timeout: 30_000 }).toBe(true);
    const during = await getDesktopState(window);
    const duringLead = during.workspaces
      .flatMap((workspace) => workspace.sessions)
      .find((s) => s.id === lead.sessionId);
    expect(duringLead?.status).toBe("running");
    expect(duringLead?.archivedAt).toBeUndefined();
    expect(during.activeView).toBe("new-thread");
    await expect(leadRow).toHaveCount(0);

    release();
    await expect
      .poll(
        async () =>
          (await sessionsOf(window))
            .filter((session) => session.archivedAt)
            .map((session) => session.id)
            .sort(),
        { timeout: 30_000 },
      )
      .toEqual([lead.sessionId, worker.sessionId].sort());
    const state = await getDesktopState(window);
    expect(state.activeView).toBe("new-thread");
    const sessions = state.workspaces.flatMap((workspace) => workspace.sessions);
    expect(sessions.filter((session) => session.archivePending)).toEqual([]);
    expect(sessions.filter((session) => session.status === "running")).toEqual([]);
    const pending = Object.values(state.sessionExtensionUiBySession).reduce(
      (total, ui) => total + ui.pendingDialogs.length,
      0,
    );
    expect(pending).toBe(0);
  } finally {
    release();
    await rig.close();
  }
});

test("a stopped run after done and archive lists the task again", async () => {
  test.setTimeout(150_000);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const { rig, lead, worker } = await doneAndArchiveWithHeldReply(held, "archive-stopped-task");
  try {
    const { window } = rig;
    await expect
      .poll(
        async () => (await sessionsOf(window)).find((s) => s.id === lead.sessionId)?.archivePending,
        { timeout: 30_000 },
      )
      .toBe(true);
    await window.evaluate(async (ref) => {
      await globalThis.window.piApp?.selectSession(ref);
      await globalThis.window.piApp?.cancelCurrentRun();
    }, lead);
    await expect
      .poll(async () => (await sessionsOf(window)).find((s) => s.id === lead.sessionId)?.status, {
        timeout: 30_000,
      })
      .not.toBe("running");
    await expect
      .poll(async () => (await sessionsOf(window)).some((s) => s.archivePending), {
        timeout: 30_000,
      })
      .toBe(false);
    const sessions = await sessionsOf(window);
    expect(sessions.find((s) => s.id === lead.sessionId)?.archivedAt).toBeUndefined();
    for (const id of [lead.sessionId, worker.sessionId]) {
      expect(sessions.find((s) => s.id === id)?.archivePending).toBeUndefined();
    }
    const leadRow = window.locator(
      `.session-row[data-session-id="${lead.sessionId}"]:not(.session-list--archived .session-row)`,
    );
    await expect(leadRow).toHaveCount(1);
  } finally {
    release();
    await rig.close();
  }
});

test("a message queued before done is handled first", async () => {
  test.setTimeout(150_000);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const { worktree, envOverrides } = await mergedTask("queued-before-done");
  const doneCall = { tool: "set_stage", args: { stage: "done", summary: "Ships it." } };
  const rig = await startStopWorkRig({
    workspacePath: worktree,
    envOverrides,
    reply: (request) => {
      const lastUser = request.messages.map((message) => message.role).lastIndexOf("user");
      const asked = request.messages[lastUser]?.content ?? "";
      const results = request.messages.slice(lastUser + 1).filter((m) => m.role === "tool").length;
      if (asked.includes(MOVE_TO_DONE))
        return results === 0 ? held.then(() => doneCall) : { text: "Ending the turn" };
      if (asked.includes("one more thing"))
        return results === 0 ? doneCall : { text: "Task is done" };
      return { text: "Lead ok" };
    },
  });
  try {
    const { window } = rig;
    await waitForWorkspaceByPath(window, worktree);
    await startThreadFromSurface(window, { prompt: "Lead this task." });
    await expect(
      window.locator(".timeline-item--assistant .message__content").filter({ hasText: "Lead ok" }),
    ).toBeVisible({ timeout: 30_000 });
    const lead = await selectedRef(window);
    const composer = window.getByTestId("composer");
    await composer.fill(MOVE_TO_DONE);
    await composer.press("Enter");
    await expect
      .poll(async () => (await sessionsOf(window)).find((s) => s.id === lead.sessionId)?.status)
      .toBe("running");
    const queue = window.getByTestId("queued-composer-message");
    await composer.fill("!echo waited");
    await composer.press("Enter");
    await expect(queue).toHaveCount(1);
    await composer.fill("one more thing");
    await composer.press("Enter");
    await expect(queue).toHaveCount(2);

    release();
    const card = window.getByRole("region", { name: QUESTION });
    await expect(card).toBeVisible({ timeout: 30_000 });
    const toolResults = rig.server.requests
      .flatMap((request) => request.messages)
      .filter((message) => message.role === "tool")
      .map((message) => message.content);
    expect(toolResults[0]).toContain("A queued message waits for you in this thread.");
    expect(toolResults[0]).toContain("stage stays monitor");
    const asked = rig.server.requests.at(-1)!.messages.filter((m) => m.role === "user");
    expect(asked.at(-1)?.content).toContain("one more thing");
    expect(JSON.stringify(asked)).toContain("waited");
    await expect(queue).toHaveCount(0);
  } finally {
    release();
    await rig.close();
  }
});
