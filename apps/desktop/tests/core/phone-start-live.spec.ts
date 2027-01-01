import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  createNamedThread,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  selectSession,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
  type InteractivePhone,
} from "../helpers/remote-bridge";
import type { ScriptedChatRequest, ScriptedReply } from "../helpers/scripted-openai-server";
import { threadContext } from "../helpers/state-push-log";
import { startStopWorkRig } from "../helpers/stop-work-rig";

test.afterEach(stopStartedRelays);

test.skip(process.platform !== "darwin", "Phone access runs on macOS only");

const run = promisify(execFile);

type Snapshot = Extract<Message, { type: "state_snapshot" }>;
type Change = Extract<Message, { type: "state_change" }>;
const isSnapshot = (message: Message): message is Snapshot => message.type === "state_snapshot";
const isChange = (message: Message): message is Change => message.type === "state_change";

function reply(request: ScriptedChatRequest): ScriptedReply {
  if (!request.toolNames.includes("ask_user")) return { text: "ok" };
  const lastUser = request.messages.map((message) => message.role).lastIndexOf("user");
  const tools = request.messages.slice(lastUser + 1).filter((message) => message.role === "tool");
  if (tools.length === 0) return { tool: "bash", args: { command: "echo step-one" } };
  if (tools.length === 1) {
    return {
      tool: "ask_user",
      args: {
        question: "Which colour?",
        context: "Pick one.",
        options: ["Red (recommended)", "Blue"],
      },
    };
  }
  return { text: "All done" };
}

const askUserRequests = (requests: readonly ScriptedChatRequest[]) =>
  requests.filter((request) => request.toolNames.includes("ask_user")).length;

for (const environment of ["local", "worktree"] as const) {
  test(`a thread started from the phone shows its work and its question live (${environment})`, async () => {
    test.setTimeout(240_000);
    const relay = await startLocalRelay();
    const userDataDir = await makeUserDataDir();
    const repo = await makeGitWorkspace(`phone-start-live-${environment}`);
    if (environment === "worktree") {
      await mkdir(join(repo, "openspec"), { recursive: true });
      await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
      await run("git", ["add", "."], { cwd: repo });
      await run("git", ["commit", "-m", "openspec"], { cwd: repo });
    }
    await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
    const rig = await startStopWorkRig({
      workspacePath: repo,
      userDataDir,
      reply,
    });
    let phone: InteractivePhone | undefined;
    try {
      const { window, harness } = rig;
      await createNamedThread(window, "Other thread");
      await turnOnPhoneAccess(window);
      const payload = await createRemotePairing(harness);
      phone = await startInteractivePhone({
        payload,
        identity: newTestPhoneIdentity(),
        pair: true,
      });
      await allowAwaitingPhone(window);
      phone.send({ type: "subscribe", content: {} });
      const first = (await phone.next(isSnapshot)) as Snapshot;
      const project = first.content.projects[0]!.id;
      phone.send({ type: "new_thread_options_request", content: { project } });
      phone.send({
        type: "start_thread",
        content: { id: "s1", project, environment, kind: "spec", text: "go" } as never,
      });
      const result = (await phone.next(
        (message) => message.type === "command_result" && message.content.id === "s1",
        120_000,
      )) as Extract<Message, { type: "command_result" }>;
      const thread = result.content.thread!;
      expect(thread).toBeTruthy();
      phone.send({ type: "subscribe", content: { thread } });

      const seen = { card: undefined as { id: string } | undefined, step: false, needs: false };
      await phone.next((message) => {
        if (isSnapshot(message) || isChange(message)) {
          const { content } = message;
          const card = content.cards?.find((candidate) => candidate.heading === "Which colour?");
          if (card) seen.card = card;
          if (JSON.stringify(content.transcript ?? {}).includes("step-one")) seen.step = true;
          if (
            content.threads?.some((candidate) => candidate.id === thread && candidate.needs_you)
          ) {
            seen.needs = true;
          }
        }
        return seen.card !== undefined && seen.step && seen.needs;
      }, 60_000);

      await window.locator(".sidebar").getByText("Thread title").first().click();
      await expect(window.locator("[data-question-card]")).toContainText("Which colour?", {
        timeout: 15_000,
      });
      await expect(window.getByTestId("transcript")).toContainText("step-one");

      phone.send({
        type: "command",
        content: {
          id: "a1",
          thread,
          action: { type: "answer", content: { card: seen.card!.id, option: 0 } },
        },
      });
      let done = false;
      await phone.next((message) => {
        if (isSnapshot(message) || isChange(message)) {
          if (JSON.stringify(message.content.transcript ?? {}).includes("All done")) done = true;
        }
        return done;
      }, 60_000);
    } finally {
      await phone?.close();
      await rig.close();
    }
  });
}

test("a thread started on the New thread screen still shows its work and its question live", async () => {
  test.setTimeout(180_000);
  const workspacePath = await makeWorkspace("new-thread-live");
  const rig = await startStopWorkRig({ workspacePath, reply });
  try {
    const { window } = rig;
    await openNewThread(window);
    await window.getByLabel("New thread prompt").fill("go");
    const start = window.getByRole("button", { name: "Start thread" });
    await expect(start).toBeEnabled({ timeout: 15_000 });
    await start.click();
    await expect(window.getByTestId("transcript")).toContainText("step-one", { timeout: 60_000 });
    await expect(window.locator("[data-question-card]")).toContainText("Which colour?");
    await answerCard(window, "Red (recommended)");
    await expect(window.getByTestId("transcript")).toContainText("All done", { timeout: 30_000 });
  } finally {
    await rig.close();
  }
});

test("opening a thread the desktop missed shows its output so far and an answerable question", async () => {
  test.setTimeout(180_000);
  const workspacePath = await makeWorkspace("phone-start-unheard");
  const rig = await startStopWorkRig({ workspacePath, reply });
  try {
    const { window, harness } = rig;
    await createNamedThread(window, "Missed");
    const missed = await threadContext(window, "Missed");
    await createNamedThread(window, "Other thread");
    await harness.electronApp.evaluate(
      (_electron, args: { ref: SessionRef; text: string }) =>
        (
          globalThis as unknown as {
            __PI_APP_TEST_HOOKS: { sendUnheard(ref: SessionRef, text: string): void };
          }
        ).__PI_APP_TEST_HOOKS.sendUnheard(args.ref, args.text),
      { ref: missed.sessionRef, text: "go" },
    );
    await expect
      .poll(() => askUserRequests(rig.server.requests), { timeout: 60_000 })
      .toBeGreaterThanOrEqual(2);
    await selectSession(window, "Missed");
    await expect(window.getByTestId("transcript")).toContainText("step-one", { timeout: 15_000 });
    await expect(window.locator("[data-question-card]")).toContainText("Which colour?");
    await answerCard(window, "Red (recommended)");
    await expect(window.getByTestId("transcript")).toContainText("All done", { timeout: 30_000 });
  } finally {
    await rig.close();
  }
});
