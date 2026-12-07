import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
} from "../helpers/electron-app";

const MODELS = {
  parent: { provider: "claude-bridge", modelId: "claude-opus-5-5" },
  claudeChild: { provider: "claude-bridge", modelId: "claude-sonnet-5-5" },
  openaiChild: { provider: "openai-codex", modelId: "gpt-6.2-sol" },
};

interface Fixture {
  readonly harness: Awaited<ReturnType<typeof launchDesktop>>;
  readonly window: Page;
  readonly ids: { parent: string; claudeChild: string; openaiChild: string };
}

async function launch(options: { customModels?: boolean } = {}): Promise<Fixture> {
  const userDataDir = await makeUserDataDir("pi-sidebar-model-mark-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("sidebar-model-mark");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: Boolean(options.customModels),
    withDefaultModel: false,
    enabledModels: options.customModels
      ? ["openai/gpt-5", "anthropic/claude-mark-test"]
      : undefined,
  });
  if (options.customModels) {
    await mkdir(agentDir, { recursive: true });
    await writeFile(
      join(agentDir, "models.json"),
      JSON.stringify({
        providers: {
          anthropic: {
            baseUrl: "http://127.0.0.1:9",
            api: "anthropic-messages",
            apiKey: "unused",
            models: [{ id: "claude-mark-test", name: "Claude Mark Test" }],
          },
        },
      }),
    );
  }
  const seed = async (title: string, model: { provider: string; modelId: string }) =>
    (
      await seedNamedTextSessionFixture(agentDir, workspacePath, {
        title,
        userText: "mark",
        assistantText: `${title} reply`,
        model,
      })
    ).sessionId;
  const parent = await seed("Lead thread", MODELS.parent);
  const claudeChild = await seed(
    "Claude worker",
    options.customModels
      ? { provider: "anthropic", modelId: "claude-mark-test" }
      : MODELS.claudeChild,
  );
  const openaiChild = await seed("OpenAI worker", MODELS.openaiChild);
  const iso = new Date().toISOString();
  const orchestrationChildren: OrchestrationChildThread[] = [
    ["Claude worker", claudeChild],
    ["OpenAI worker", openaiChild],
  ].map(([title, id], index) => ({
    id: `child-${index}`,
    parentWorkspaceId: workspacePath,
    parentSessionId: parent,
    childWorkspaceId: workspacePath,
    childSessionId: id as string,
    title: title as string,
    goal: "model mark",
    status: "complete" as const,
    latestTranscript: "fixture",
    transcript: [],
    evidence: [],
    createdAt: iso,
    updatedAt: iso,
  }));
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: parent,
      threadGrouping: "workspace",
      orchestrationChildren,
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await expect(window.locator(".session-row").first()).toBeVisible();
  await window.getByRole("button", { name: "Expand children of Lead thread", exact: true }).click();
  return { harness, window, ids: { parent, claudeChild, openaiChild } };
}

test("child threads show the mark of their saved model at launch", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch();
  try {
    const row = (id: string) => window.locator(`.session-row[data-session-id="${id}"]`);
    await expect(row(ids.claudeChild).getByRole("img", { name: "Claude model" })).toBeVisible();
    await expect(row(ids.openaiChild).getByRole("img", { name: "OpenAI model" })).toBeVisible();
    await expect(row(ids.parent).getByRole("img")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a child thread's mark follows a model change", async () => {
  test.setTimeout(60_000);
  const { harness, window, ids } = await launch({ customModels: true });
  try {
    const row = window.locator(`.session-row[data-session-id="${ids.claudeChild}"]`);
    await expect(row.getByRole("img", { name: "Claude model" })).toBeVisible();
    await row.locator(".session-row__select").click();
    const footer = window.locator(".composer__bar");
    await footer.getByRole("button", { name: "anthropic:claude-mark-test" }).click();
    await footer.getByRole("button", { name: "GPT-5" }).click();
    await expect(footer.getByRole("button", { name: "openai:gpt-5" })).toBeVisible();
    await expect(row.getByRole("img", { name: "OpenAI model" })).toBeVisible();
    await expect(row.getByRole("img", { name: "Claude model" })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
