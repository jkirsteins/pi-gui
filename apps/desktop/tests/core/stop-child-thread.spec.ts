import { existsSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  getDesktopState,
  getSelectedTranscript,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  selectSession,
} from "../helpers/electron-app";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import {
  blockingCommand,
  childOf,
  childRef,
  createChild,
  endsWithToolResult,
  firstUser,
  selectedRef,
  sessionOf,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";

const FOLLOW_UP = "QUEUED FOLLOW-UP: keep going";
const STEER_MESSAGE = "the pull request is merged, stop now";

/** A worker's brief names the directory its bash call waits on: `WORKER GATE=<dir>`. */
function gateOf(request: ScriptedChatRequest): string | undefined {
  return /^(?:Role:[^\n]*\n)?WORKER GATE=(\S+)/.exec(firstUser(request))?.[1];
}

const isWorker = (request: ScriptedChatRequest) => gateOf(request) !== undefined;

function lastIndexOfRole(messages: readonly { readonly role: string }[], role: string): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === role) return index;
  }
  return -1;
}

/** Workers block in bash until released, then answer; other threads follow STOP_AND_ARCHIVE. */
function reply(request: ScriptedChatRequest) {
  const gate = gateOf(request);
  if (gate) {
    if (userMessages(request).some((message) => message.includes(FOLLOW_UP)))
      return { text: "Follow-up handled" };
    return endsWithToolResult(request)
      ? { text: "Worker done" }
      : { tool: "bash", args: { command: blockingCommand(gate) } };
  }
  const messages = request.messages;
  const lastUser = lastIndexOfRole(messages, "user");
  const order = /STOP_AND_ARCHIVE (\S+)/.exec(messages[lastUser]?.content ?? "");
  if (!order) return { text: "Parent ok" };
  const step = messages.slice(lastUser + 1).filter((message) => message.role === "tool").length;
  if (step === 0)
    return { tool: "stop_child_thread", args: { thread_id: order[1], reason: "PR merged" } };
  if (step === 1) return { tool: "archive_child_threads", args: { thread_ids: [order[1]] } };
  return { text: "Stopped and archived" };
}

async function newGate(): Promise<string> {
  return mkdtemp(join(tmpdir(), "pi-stop-child-"));
}

async function startBlockedWorker(rig: StopWorkRig, parent: SessionRef, gate: string) {
  const created = await createChild(
    rig.harness,
    parent,
    `Role: implementer | Task: t\nWORKER GATE=${gate}\nWait for the gate.`,
  );
  const child = await childOf(rig.window, parent, String(created.details?.childSessionId));
  await expect.poll(() => existsSync(join(gate, "started")), { timeout: 30_000 }).toBe(true);
  return child;
}

async function release(gate: string): Promise<void> {
  await writeFile(join(gate, "release"), "").catch(() => undefined);
}

test("a parent stops a child mid-tool-call and then archives it", async () => {
  test.setTimeout(120_000);
  const gate = await newGate();
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("stop-child-archive"),
    reply,
  });
  try {
    await createNamedThread(rig.window, "Parent thread");
    const parent = await selectedRef(rig.window);
    const child = await startBlockedWorker(rig, parent, gate);
    const queued = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: parent,
      params: { thread_id: child.id, message: FOLLOW_UP },
    });
    expect(queued.details?.status).toBe("queued");

    // The parent's own turn stops the child, then archives it.
    await selectSession(rig.window, "Parent thread");
    await rig.window.getByTestId("composer").fill(`STOP_AND_ARCHIVE ${child.id}`);
    await rig.window.keyboard.press("Enter");
    await expect(
      rig.window
        .locator(".timeline-item--assistant .message__content")
        .filter({ hasText: "Stopped and archived" }),
    ).toBeVisible({ timeout: 30_000 });

    const parentRequests = rig.server.requests.filter(
      (request) => !isWorker(request) && userMessages(request).some((m) => m.includes(child.id)),
    );
    const toolResults = parentRequests.at(-1)?.messages.filter((m) => m.role === "tool") ?? [];
    expect(toolResults.map((message) => message.content)).toEqual([
      expect.stringContaining("Stopped"),
      expect.stringContaining(`Archived: ${child.id}`),
    ]);
    const ref = childRef(child);
    expect((await sessionOf(rig.window, ref))?.archivedAt).toBeTruthy();
    expect((await sessionOf(rig.window, ref))?.status).toBe("idle");

    await release(gate);
    await rig.window.waitForTimeout(3_000);
    expect(
      rig.server.requests.some((request) =>
        userMessages(request).some((message) => message.includes(FOLLOW_UP)),
      ),
    ).toBe(false);
  } finally {
    await release(gate);
    await rig.close();
  }
});

test("stopping a thread that is not a direct child is refused", async () => {
  test.setTimeout(120_000);
  const gates = [await newGate(), await newGate(), await newGate()];
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("stop-child-refused"),
    reply,
  });
  try {
    await createNamedThread(rig.window, "Sibling thread");
    const sibling = await selectedRef(rig.window);
    await createNamedThread(rig.window, "Parent thread");
    const parent = await selectedRef(rig.window);
    const child = await startBlockedWorker(rig, parent, gates[0]!);
    const grandchild = await startBlockedWorker(rig, childRef(child), gates[1]!);
    const siblingChild = await startBlockedWorker(rig, sibling, gates[2]!);

    const refusal = "Only direct child threads of this thread can be stopped.";
    for (const threadId of [grandchild.id, grandchild.childSessionId, sibling.sessionId, "nope"]) {
      const result = await runOrchestrationRuntimeTool(rig.harness, {
        toolName: "stop_child_thread",
        sessionRef: parent,
        params: { thread_id: threadId, reason: "Not mine" },
      });
      expect(result.details?.error, threadId).toBe(refusal);
    }
    // A sibling's own child is not this parent's child either.
    const foreign = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "stop_child_thread",
      sessionRef: parent,
      params: { thread_id: siblingChild.id, reason: "Not mine" },
    });
    expect(foreign.details?.error).toBe(refusal);

    await rig.window.waitForTimeout(1_000);
    for (const running of [grandchild, siblingChild, child]) {
      expect((await sessionOf(rig.window, childRef(running)))?.status).toBe("running");
    }
  } finally {
    for (const gate of gates) await release(gate);
    await rig.close();
  }
});

test("the stopped child's transcript says its parent stopped it", async () => {
  test.setTimeout(120_000);
  const gate = await newGate();
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("stop-child-note"),
    reply,
  });
  try {
    await createNamedThread(rig.window, "Parent thread");
    const parent = await selectedRef(rig.window);
    const child = await startBlockedWorker(rig, parent, gate);
    const workerRequests = () => rig.server.requests.filter(isWorker).length;

    const result = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "stop_child_thread",
      sessionRef: parent,
      params: { thread_id: child.id, reason: "PR merged" },
    });
    expect(result.details?.error).toBeUndefined();
    const requestsAfterStop = workerRequests();

    const note = 'Stopped by parent thread "Parent thread": PR merged';
    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.selectSession(target);
    }, childRef(child));
    await expect(rig.window.locator(".timeline-item").filter({ hasText: note })).toBeVisible({
      timeout: 15_000,
    });
    const transcript = (await getSelectedTranscript(rig.window))?.transcript ?? [];
    expect(
      transcript.some((item) => item.kind === "custom" && item.text.includes(note)),
      JSON.stringify(transcript),
    ).toBe(true);

    await release(gate);
    await rig.window.waitForTimeout(2_000);
    expect((await sessionOf(rig.window, childRef(child)))?.status).toBe("idle");
    expect(workerRequests()).toBe(requestsAfterStop);
  } finally {
    await release(gate);
    await rig.close();
  }
});

test("a message reaches a running child before its run ends", async () => {
  test.setTimeout(120_000);
  const gate = await newGate();
  const rig = await startStopWorkRig({
    workspacePath: await makeWorkspace("stop-child-steer"),
    reply,
  });
  try {
    await createNamedThread(rig.window, "Parent thread");
    const parent = await selectedRef(rig.window);
    const child = await startBlockedWorker(rig, parent, gate);

    const sent = await runOrchestrationRuntimeTool(rig.harness, {
      toolName: "send_message_to_thread",
      sessionRef: parent,
      params: { thread_id: child.id, message: STEER_MESSAGE },
    });
    expect(sent.details?.error).toBeUndefined();
    await release(gate);
    await expect
      .poll(async () => (await sessionOf(rig.window, childRef(child)))?.status, {
        timeout: 30_000,
      })
      .toBe("idle");

    // The first model call after the bash result is still the same run, and it already
    // carries the message.
    const afterTool = rig.server.requests.find(
      (request) => isWorker(request) && request.messages.some((m) => m.role === "tool"),
    );
    expect(afterTool).toBeDefined();
    const lastTool = lastIndexOfRole(afterTool!.messages, "tool");
    expect(
      afterTool!.messages
        .slice(lastTool + 1)
        .some((m) => m.role === "user" && m.content.includes(STEER_MESSAGE)),
    ).toBe(true);
    const state = await getDesktopState(rig.window);
    expect(state.lastError).toBeUndefined();
  } finally {
    await release(gate);
    await rig.close();
  }
});
