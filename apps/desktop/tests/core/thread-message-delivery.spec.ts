import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  selectSession,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

const DELEGATE_ASK = "Tell the sibling thread to rebase.";
const DELEGATE_MESSAGE = "Rebase please.";

async function selectedSessionRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  if (!state.selectedWorkspaceId || !state.selectedSessionId) {
    throw new Error("Expected a selected session");
  }
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function sessionStatus(window: Page, ref: SessionRef): Promise<string | undefined> {
  const state = await getDesktopState(window);
  return state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)
    ?.sessions.find((session) => session.id === ref.sessionId)?.status;
}

/** Title requests (no tools) answer at once; every agent turn never answers, except the delegating sender. */
function hangingAgents(request: ScriptedChatRequest): ScriptedReply {
  if (!request.toolNames.includes("send_message_to_thread")) return { text: "Thread title" };
  const last = request.messages[request.messages.length - 1];
  const ask =
    [...request.messages].reverse().find((message) => message.role === "user")?.content ?? "";
  if (!ask.includes(DELEGATE_ASK)) return { hang: true };
  if (last?.role === "tool") {
    if (/message to thread/.test(last.content)) return { text: "Delegated." };
    const line = /- (\S+) \(workspace[^)]*\): Sibling thread/.exec(last.content);
    if (!line) return { text: `No target in: ${last.content}` };
    return {
      tool: "send_message_to_thread",
      args: { thread_id: line[1], message: DELEGATE_MESSAGE },
    };
  }
  return { tool: "list_threads", args: {} };
}

async function writeScriptedModel(agentDir: string, baseUrl: string): Promise<void> {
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
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
}

async function withScriptedApp(
  workspaceNames: readonly string[],
  run: (context: {
    harness: DesktopHarness;
    window: Page;
    workspaces: readonly string[];
    pendingRequestCount: () => number;
  }) => Promise<void>,
): Promise<void> {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspaces = await Promise.all(workspaceNames.map((name) => makeWorkspace(name)));
  const server = await startScriptedOpenAiServer(hangingAgents);
  await writeScriptedModel(agentDir, server.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: workspaces,
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    await run({
      harness,
      window: await harness.firstWindow(),
      workspaces,
      pendingRequestCount: server.pendingRequestCount,
    });
  } finally {
    await harness.close();
    await server.close();
  }
}

test("returns while an idle same-project recipients turn is in flight", async () => {
  test.setTimeout(90_000);
  await withScriptedApp(["tmd-same"], async ({ harness, window, pendingRequestCount }) => {
    await createNamedThread(window, "Recipient thread");
    const recipient = await selectedSessionRef(window);
    await createNamedThread(window, "Sender thread");
    const sender = await selectedSessionRef(window);

    const result = await test.step("the tool returns before the recipient's turn ends", () =>
      runOrchestrationRuntimeTool(harness, {
        toolName: "send_message_to_thread",
        sessionRef: sender,
        params: { thread_id: recipient.sessionId, message: "Start working." },
      }));

    expect(result.details?.error).toBeUndefined();
    expect(result.details?.status).toBe("sent");
    expect(result.content[0]?.text).toMatch(/^Sent message/);
    await expect.poll(() => pendingRequestCount()).toBeGreaterThan(0);
    await expect.poll(() => sessionStatus(window, recipient)).toBe("running");
  });
});

test("returns while an idle other-project recipients turn is in flight", async () => {
  test.setTimeout(90_000);
  await withScriptedApp(
    ["tmd-alpha", "tmd-beta"],
    async ({ harness, window, workspaces, pendingRequestCount }) => {
      await createNamedThread(window, "Recipient thread", {
        workspaceName: basename(workspaces[1]!),
      });
      const recipient = await selectedSessionRef(window);
      await createNamedThread(window, "Sender thread", { workspaceName: basename(workspaces[0]!) });
      const sender = await selectedSessionRef(window);

      const result = await test.step("the tool returns before the recipient's turn ends", () =>
        runOrchestrationRuntimeTool(harness, {
          toolName: "send_message_to_thread",
          sessionRef: sender,
          params: {
            thread_id: `${recipient.workspaceId}:${recipient.sessionId}`,
            message: "Start working.",
          },
        }));

      expect(result.details?.error).toBeUndefined();
      expect(result.details?.status).toBe("sent");
      expect(result.details?.project).toBe(basename(workspaces[1]!));
      await expect.poll(() => sessionStatus(window, recipient)).toBe("running");
      await expect.poll(() => pendingRequestCount()).toBeGreaterThan(0);
    },
  );
});

test("reports a recipient that cannot start its turn", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("tmd-noauth");
  await seedAgentDir(agentDir, { withOpenAiAuth: false });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Recipient thread");
    const recipient = await selectedSessionRef(window);
    await createNamedThread(window, "Sender thread");
    const sender = await selectedSessionRef(window);

    const result = await runOrchestrationRuntimeTool(harness, {
      toolName: "send_message_to_thread",
      sessionRef: sender,
      params: { thread_id: recipient.sessionId, message: "Start working." },
    });

    expect(String(result.details?.error)).toMatch(
      /API key|authentication|credential|Unknown provider/i,
    );
    expect(result.content[0]?.text).toMatch(/API key|authentication|credential|Unknown provider/i);
    expect(result.content[0]?.text).not.toMatch(/^Sent message/);
    expect(result.details?.status).toBeUndefined();
  } finally {
    await harness.close();
  }
});

test("queues for a running recipient and returns at once", async () => {
  test.setTimeout(90_000);
  await withScriptedApp(["tmd-queue"], async ({ harness, window, pendingRequestCount }) => {
    await createNamedThread(window, "Recipient thread");
    const recipient = await selectedSessionRef(window);
    await window.getByTestId("composer").fill("Work slowly.");
    await window.getByTestId("composer").press("Enter");
    await expect.poll(() => sessionStatus(window, recipient)).toBe("running");
    await expect.poll(() => pendingRequestCount()).toBeGreaterThan(0);
    await createNamedThread(window, "Sender thread");
    const sender = await selectedSessionRef(window);

    const result = await runOrchestrationRuntimeTool(harness, {
      toolName: "send_message_to_thread",
      sessionRef: sender,
      params: { thread_id: recipient.sessionId, message: "Then do this." },
    });

    expect(result.details?.status).toBe("queued");
    expect(Number(result.details?.queuedMessageCount)).toBeGreaterThanOrEqual(1);
    expect(pendingRequestCount()).toBeGreaterThan(0);
  });
});

test("sender row stops running while the recipient still runs", async () => {
  test.setTimeout(120_000);
  await withScriptedApp(["tmd-row"], async ({ window, pendingRequestCount }) => {
    await createNamedThread(window, "Sibling thread");
    const sibling = await selectedSessionRef(window);
    await createNamedThread(window, "Sender thread");
    const sender = await selectedSessionRef(window);

    await window.getByTestId("composer").fill(DELEGATE_ASK);
    await window.getByTestId("composer").press("Enter");
    await expect(window.getByTestId("transcript")).toContainText("Delegated.");

    await expect.poll(() => sessionStatus(window, sender)).toBe("idle");
    await expect(
      window.locator(`.session-row[data-session-id="${sender.sessionId}"]`).first(),
    ).toBeVisible();
    await expect(
      window.locator(
        `.session-row[data-session-id="${sender.sessionId}"] .session-row__status--running`,
      ),
    ).toHaveCount(0);
    await expect.poll(() => sessionStatus(window, sibling)).toBe("running");
    expect(pendingRequestCount()).toBeGreaterThan(0);
    await selectSession(window, "Sibling thread");
  });
});
