import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

const broken = [
  "sequenceDiagram",
  "  participant P as Phone",
  "  participant R as Relay",
  "  participant D as Desktop",
  "  P->>R: pair request",
  "  R->>D: forward",
  "  D-->>R: approve",
  "  alt first connection",
  "    R->>R: verify chain, app id, counter; remember key",
  "  else later connection",
  "    R->>R: check key",
  "  end",
].join("\n");
const fixed = broken.replace("counter; remember key", "counter, remember key");
const contextOf = (diagram: string) =>
  ["The pairing flow:", "", "```mermaid", diagram, "```"].join("\n");
const askWith = (diagram: string) => ({
  tool: "ask_user",
  args: {
    question: "Is this the flow?",
    options: ["Yes", "No"],
    context: contextOf(diagram),
  },
});

test("a card with a broken diagram is refused and the fixed diagram shows on the card", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mermaid-checks");
  const model = await startScriptedOpenAiServer((request) => {
    const last = request.messages[request.messages.length - 1];
    if (last?.role === "tool") {
      return last.content.includes("was refused") ? askWith(fixed) : { text: "Thanks." };
    }
    const ask = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    return ask === "ask" ? askWith(broken) : { text: "Thread title" };
  });
  const agentDir = await seedScriptedModelAgentDir(userDataDir, model.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Card thread");
    await window.getByTestId("composer").fill("ask");
    await window.getByTestId("composer").press("Enter");

    const card = window.locator("[data-question-card]");
    const block = card.getByTestId("mermaid-block");
    await expect(block).toHaveAttribute("data-state", "diagram", { timeout: 60_000 });
    await expect(block.locator("svg")).toContainText("remember key");
    expect(await card.count()).toBe(1);

    const refusalRequest = model.requests.find((request) => {
      const last = request.messages[request.messages.length - 1];
      return last?.role === "tool" && last.content.includes("was refused");
    });
    const refusal = refusalRequest?.messages[refusalRequest.messages.length - 1]?.content ?? "";
    expect(refusal).toContain("ask_user was refused");
    expect(refusal).toContain("In context:");
    expect(refusal).toContain("Mermaid block 1 (its fence starts on line 3)");
    expect(refusal).toContain(
      [
        "Parse error on line 9:",
        "...ounter; remember key  else later connec",
        "-----------------------^",
      ].join("\n"),
    );
    expect(refusal).not.toContain("Expecting");

    await answerCard(window, "Yes");
    await expect(window.getByTestId("question-record")).toHaveCount(1, { timeout: 60_000 });
  } finally {
    await harness.close();
    await model.close();
  }
});
