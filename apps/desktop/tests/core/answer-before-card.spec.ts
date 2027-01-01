import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

const ANSWER = "Left is shorter by 2 km.";
const ask = (question: string): ScriptedReply => ({
  tool: "ask_user",
  args: { question, context: "Two ways.", options: ["Left", "Right"] },
});

function script({ messages }: ScriptedChatRequest): ScriptedReply {
  const start = messages.findIndex((m) => m.role === "user" && m.content === "begin");
  if (start < 0) return { text: "Thread title" };
  switch (messages.slice(start).filter((m) => m.role === "tool").length) {
    case 0:
      return ask("Which way?");
    case 1:
    case 3:
      return ask("Which speed?");
    case 2:
      return { tool: "answer_user", args: { answer: "Left is **shorter** by 2 km." } };
    default:
      return { text: "All done." };
  }
}

test("the answer is in the thread when the next card shows", async ({}, testInfo) => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const model = await startScriptedOpenAiServer(script);
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const workspacePath = await makeWorkspace("answer-before-card");
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Asking thread");
    await window.getByTestId("composer").fill("begin");
    await window.getByTestId("send").click();
    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Which way?", { timeout: 30_000 });
    await window.getByTestId("composer").fill("how long is left?");
    await window.keyboard.press("Enter");
    await expect(card).toContainText("Which speed?", { timeout: 30_000 });

    const transcript = window.getByTestId("transcript");
    await expect(transcript).toContainText(ANSWER);
    await expect(transcript.locator("strong", { hasText: "shorter" })).toBeVisible();
    await expect(card).not.toContainText("shorter");
    const refusal = model.requests
      .at(-1)!
      .messages.filter((m) => m.role === "tool")
      .map((m) => String(m.content));
    expect(refusal[1]).toContain("No card was shown.");
    await window.screenshot({ path: testInfo.outputPath("answer-before-card.png") });

    /** The thread's messages and tool rows, in order. */
    const thread = async () =>
      ((await getSelectedTranscript(window))?.transcript ?? []).flatMap((item) =>
        item.kind === "message"
          ? [`${item.role}: ${item.text}`]
          : item.kind === "tool"
            ? [`tool: ${item.toolName}`]
            : [],
      );
    const shown = await thread();
    const answer = "assistant: Left is **shorter** by 2 km.";
    expect(shown.filter((line) => line === answer)).toHaveLength(1);
    expect(shown.indexOf(answer)).toBeGreaterThan(shown.indexOf("user: how long is left?"));
    expect(shown).not.toContain("tool: answer_user");

    await card.getByText("Left", { exact: true }).click();
    await window.getByTestId("send").click();
    await expect(transcript).toContainText("All done.");
    await window.screenshot({ path: testInfo.outputPath("answer-in-thread.png") });
    const before = await thread();
    await window.reload();
    await expect(window.getByTestId("transcript")).toContainText(ANSWER, { timeout: 30_000 });
    await expect.poll(thread).toEqual(before);
    expect(before.filter((line) => line === answer)).toHaveLength(1);
  } finally {
    await harness.close().catch(() => undefined);
    await model.close();
  }
});
