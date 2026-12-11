import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  writeProjectExtension,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

const recorder = (logPath: string) => String.raw`
import { appendFileSync } from "node:fs";
export default function recorder(pi) {
  pi.registerFlag("pi-gui-parent-session", { type: "string", description: "Parent session id" });
  const record = (event, ctx) => {
    const flag = pi.getFlag("pi-gui-parent-session");
    appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({
      event,
      session: ctx.sessionManager.getSessionId(),
      flag: typeof flag === "string" ? flag : null,
    }) + "\n");
  };
  pi.on("session_start", async (_e, ctx) => record("session_start", ctx));
  pi.on("input", async (_e, ctx) => { record("input", ctx); return { action: "continue" }; });
  pi.on("agent_start", async (_e, ctx) => record("agent_start", ctx));
}
`;

test("a child thread reads its parent session id, also after a restart", async () => {
  test.setTimeout(180_000);
  const modelServer = await startScriptedOpenAiServer(() => ({ text: "ok" }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("child-parent-flag");
  const logPath = join(userDataDir, "flags.log");
  await writeProjectExtension(workspacePath, "recorder.ts", recorder(logPath));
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
          baseUrl: modelServer.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const records = async () =>
    (await readFile(logPath, "utf8").catch(() => ""))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { event: string; session: string; flag: string | null });

  let harness = await launch();
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Parent thread");
    const state = await getDesktopState(window);
    const parent = { workspaceId: state.selectedWorkspaceId!, sessionId: state.selectedSessionId! };
    await runOrchestrationRuntimeTool(harness, {
      toolName: "create_child_thread",
      toolCallId: "create-child-call",
      sessionRef: parent,
      params: { prompt: "Role: implementer | Effort: medium | Task: demo\nDo the work." },
    });
    const child = (await getDesktopState(window)).orchestrationChildren[0]!;
    expect(child.parentSessionId).toBe(parent.sessionId);

    await expect
      .poll(async () =>
        (await records()).some((r) => r.event === "input" && r.session === child.childSessionId),
      )
      .toBe(true);
    const first = await records();
    expect(
      first
        .filter((r) => r.session === child.childSessionId)
        .every((r) => r.flag === parent.sessionId),
    ).toBe(true);
    expect(first.filter((r) => r.session === parent.sessionId).every((r) => r.flag === null)).toBe(
      true,
    );
    const before = first.length;

    await harness.close();
    harness = await launch();
    const reopened = await harness.firstWindow();
    await runOrchestrationRuntimeTool(harness, {
      toolName: "send_message_to_thread",
      sessionRef: parent,
      params: { thread_id: child.id, message: "Another message" },
    });
    await expect
      .poll(async () =>
        (await records())
          .slice(before)
          .some((r) => r.event === "agent_start" && r.session === child.childSessionId),
      )
      .toBe(true);
    const after = (await records()).slice(before);
    expect(
      after
        .filter((r) => r.session === child.childSessionId)
        .every((r) => r.flag === parent.sessionId),
    ).toBe(true);
    expect(after.filter((r) => r.session === parent.sessionId).every((r) => r.flag === null)).toBe(
      true,
    );
    void reopened;
  } finally {
    await harness.close();
    await modelServer.close?.();
  }
});
