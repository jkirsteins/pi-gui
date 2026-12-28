import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import { graphqlAnswer } from "../../../../plugins/lifecycle/test/support/checks";
import {
  makeGitWorkspace,
  runScheduledTaskRuntimeTool,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  blockingCommand,
  childOf,
  childRef,
  createChild,
  createWakeUp,
  scheduledTask,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const MOVE_TO_DONE = "MOVE TO DONE";

const says = (request: ScriptedChatRequest, marker: string) =>
  userMessages(request).some((message) => message.includes(marker));
const toolResults = (request: ScriptedChatRequest) =>
  request.messages.filter((message) => message.role === "tool");
const gateIn = (request: ScriptedChatRequest, who: string) =>
  userMessages(request)
    .map((message) => new RegExp(`${who} GATE=(\\S+)`).exec(message)?.[1])
    .find(Boolean);

/**
 * The babysitter pushes (refused: its pull request is merged), then waits in bash. Another
 * thread only waits in bash. The lead moves the task to done when told to.
 */
function reply(request: ScriptedChatRequest) {
  const babysitterGate = gateIn(request, "BABYSITTER");
  if (babysitterGate) {
    const step = toolResults(request).length;
    if (step === 0) return { tool: "bash", args: { command: "git push origin HEAD" } };
    if (step === 1) return { tool: "bash", args: { command: blockingCommand(babysitterGate) } };
    return { text: "Babysitter done" };
  }
  const otherGate = gateIn(request, "OTHER");
  if (otherGate) {
    return toolResults(request).length === 0
      ? { tool: "bash", args: { command: blockingCommand(otherGate) } }
      : { text: "Other done" };
  }
  const lastUser = request.messages.map((message) => message.role).lastIndexOf("user");
  if (request.messages[lastUser]?.content.includes(MOVE_TO_DONE)) {
    const afterIt = request.messages.slice(lastUser + 1).filter((m) => m.role === "tool");
    return afterIt.length === 0
      ? { tool: "set_stage", args: { stage: "done", summary: "Merged." } }
      : { text: "Task is done" };
  }
  return { text: "Lead ok" };
}

/**
 * A lifecycle task worktree in monitor whose pull request gh reports as merged. The app's
 * built-in lifecycle plugin runs in its threads.
 */
async function launchTask(): Promise<{ rig: StopWorkRig; lead: SessionRef }> {
  const repo = await makeGitWorkspace("task-done-stand-down");
  await mkdir(join(repo, "openspec"), { recursive: true });
  await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  const worktree = `${repo}-task`;
  await run("git", ["worktree", "add", "-b", "pi/ship", worktree], { cwd: repo });
  await mkdir(join(worktree, ".pi-gui", "bundled-plugins", "lifecycle"), { recursive: true });
  await writeFile(
    join(worktree, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify({ stage: "monitor", taskName: "Ship it", change: "ship-it" }),
  );
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(
    join(bin, "gh"),
    [
      "#!/bin/sh",
      'case "$*" in',
      `  "pr list"*) echo '[{"number":7,"state":"MERGED"}]' ;;`,
      `  "api graphql"*) echo '${graphqlAnswer('{"number":7,"state":"MERGED","isDraft":false,"mergeable":"UNKNOWN","statusCheckRollup":[]}')}' ;;`,
      `  *) echo '{"number":7,"state":"MERGED","isDraft":false,"mergeable":"UNKNOWN","statusCheckRollup":[]}' ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "gh"), 0o755);
  const rig = await startStopWorkRig({
    workspacePath: worktree,
    reply,
    envOverrides: {
      PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
      PI_APP_TEST_EXACT_PATH: "1",
    },
  });
  await waitForWorkspaceByPath(rig.window, worktree);
  await startThreadFromSurface(rig.window, { prompt: "Lead this task." });
  await expect(
    rig.window
      .locator(".timeline-item--assistant .message__content")
      .filter({ hasText: "Lead ok" }),
  ).toBeVisible({ timeout: 30_000 });
  return { rig, lead: await selectedRef(rig.window) };
}

async function moveToDone(rig: StopWorkRig): Promise<void> {
  // The composer belongs to the thread the window shows, which can lag the selection. Both task
  // threads are titled "Ship it", so wait for the lead's own first message.
  await expect(rig.window.getByTestId("transcript")).toContainText("Lead this task.");
  await rig.window.getByTestId("composer").fill(MOVE_TO_DONE);
  await rig.window.keyboard.press("Enter");
  const card = rig.window.getByRole("region", { name: "PR #7 merged. Mark Ship it done?" });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await answerCard(rig.window, "Done, keep open", undefined, card);
  await expect(
    rig.window
      .locator(".timeline-item--assistant .message__content")
      .filter({ hasText: "Task is done" }),
  ).toBeVisible({ timeout: 30_000 });
}

function setStageResult(rig: StopWorkRig): string {
  const request = rig.server.requests.find(
    (entry) => says(entry, MOVE_TO_DONE) && toolResults(entry).length > 0,
  );
  return toolResults(request ?? { messages: [], toolNames: [] })
    .map((message) => message.content)
    .join("\n");
}

async function release(gate: string): Promise<void> {
  await writeFile(join(gate, "release"), "").catch(() => undefined);
}

test("entering done stops and archives the task's workers and deletes their schedules", async () => {
  test.setTimeout(150_000);
  const gate = await mkdtemp(join(tmpdir(), "pi-babysitter-"));
  const { rig, lead } = await launchTask();
  try {
    const created = await createChild(
      rig.harness,
      lead,
      `Role: babysitter | Effort: low | Task: Ship it\nBABYSITTER GATE=${gate}`,
    );
    const babysitter = await childOf(rig.window, lead, String(created.details?.childSessionId));
    const babysitterRef = childRef(babysitter);
    const implementerCreated = await createChild(
      rig.harness,
      lead,
      "Role: implementer | Effort: low | Task: Ship it\nBuild it.",
      "create-implementer",
    );
    const implementerRef = childRef(
      await childOf(rig.window, lead, String(implementerCreated.details?.childSessionId)),
    );
    const wakeUp = await createWakeUp(rig.harness, babysitterRef, "PR Babysitter wake-up");
    const leadCreated = await runScheduledTaskRuntimeTool(rig.harness, {
      toolName: "create_scheduled_task",
      sessionRef: lead,
      params: {
        title: "Lead reminder",
        instruction: "Check the task.",
        repeat: "interval",
        every_minutes: 30,
      },
    });
    const reminder = String(leadCreated.details?.taskId);

    // The babysitter's push after the merge is refused, then it waits mid-run.
    await expect.poll(() => existsSync(join(gate, "started")), { timeout: 30_000 }).toBe(true);
    const pushResult = rig.server.requests
      .filter((request) => gateIn(request, "BABYSITTER"))
      .flatMap(toolResults)[0]?.content;
    expect(pushResult).toMatch(/#7.*merged.*Nothing was pushed/s);
    expect((await sessionOf(rig.window, babysitterRef))?.status).toBe("running");
    expect((await scheduledTask(rig.window, wakeUp))?.status).toBe("active");

    await moveToDone(rig);

    expect(setStageResult(rig)).toContain("Stage is now done");
    await expect
      .poll(async () => (await sessionOf(rig.window, babysitterRef))?.status)
      .toBe("idle");
    await expect.poll(async () => scheduledTask(rig.window, wakeUp)).toBeUndefined();
    const doneReminder = await scheduledTask(rig.window, reminder);
    expect(doneReminder?.status).toBe("completed");
    expect(doneReminder?.nextRunAt).toBeUndefined();
    await expect
      .poll(async () => (await sessionOf(rig.window, babysitterRef))?.archivedAt)
      .toBeTruthy();
    expect((await sessionOf(rig.window, implementerRef))?.archivedAt).toBeTruthy();
    expect((await sessionOf(rig.window, lead))?.archivedAt).toBeFalsy();
    expect(await selectedRef(rig.window)).toEqual(lead);

    // The stopped run never continues.
    const babysitterRequests = () =>
      rig.server.requests.filter((request) => gateIn(request, "BABYSITTER")).length;
    const before = babysitterRequests();
    await release(gate);
    await rig.window.waitForTimeout(2_000);
    expect(babysitterRequests()).toBe(before);
    expect((await sessionOf(rig.window, babysitterRef))?.status).toBe("idle");
  } finally {
    await release(gate);
    await rig.close();
  }
});

test("entering done leaves threads, schedules and archive state outside the task alone", async () => {
  test.setTimeout(150_000);
  const workerGate = await mkdtemp(join(tmpdir(), "pi-worker-"));
  const otherGate = await mkdtemp(join(tmpdir(), "pi-other-"));
  const { rig, lead } = await launchTask();
  try {
    // A thread the lead did not start, busy and with its own wake-up.
    const created = await createChild(
      rig.harness,
      lead,
      `Role: babysitter | Effort: low | Task: Ship it\nOTHER GATE=${workerGate}`,
    );
    const worker = await childOf(rig.window, lead, String(created.details?.childSessionId));
    await expect
      .poll(() => existsSync(join(workerGate, "started")), { timeout: 30_000 })
      .toBe(true);

    await startThreadFromSurface(rig.window, { prompt: `OTHER GATE=${otherGate}` });
    const other = await selectedRef(rig.window);
    await expect.poll(() => existsSync(join(otherGate, "started")), { timeout: 30_000 }).toBe(true);
    const otherWakeUp = await createWakeUp(rig.harness, other, "Other wake-up");

    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.selectSession(target);
    }, lead);
    await moveToDone(rig);

    // The lead's own worker stood down, so the signal arrived.
    await expect
      .poll(async () => (await sessionOf(rig.window, childRef(worker)))?.status)
      .toBe("idle");
    await rig.window.waitForTimeout(1_000);
    expect((await sessionOf(rig.window, childRef(worker)))?.archivedAt).toBeTruthy();
    expect((await sessionOf(rig.window, other))?.status).toBe("running");
    expect((await sessionOf(rig.window, other))?.archivedAt).toBeFalsy();
    const task = await scheduledTask(rig.window, otherWakeUp);
    expect(task?.status).toBe("active");
    expect(task?.nextRunAt).toBeTruthy();
  } finally {
    await release(workerGate);
    await release(otherGate);
    await rig.close();
  }
});
