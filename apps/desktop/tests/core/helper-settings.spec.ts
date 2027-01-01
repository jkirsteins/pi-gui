import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  getDesktopState,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import {
  firstUser,
  childRef,
  makeLifecycleTaskWorktree,
  sessionOf,
  startStopWorkRig,
  userMessages,
} from "../helpers/stop-work-rig";

const HELPER = "HELPER TASK";
const LAST_LINE = "Report the failing step and its log.";
const PROMPT = [HELPER, "Find why the release runner times out.", LAST_LINE].join("\n");

/** Rewrites the rig's model files: a second thinking model, and `low` as the default effort. */
async function seedThinkingModels(agentDir: string) {
  const written = JSON.parse(await readFile(join(agentDir, "models.json"), "utf8")) as {
    providers: { "scripted-test": { baseUrl: string } };
  };
  const model = (id: string) => ({
    id,
    reasoning: true,
    compat: { sendSessionAffinityHeaders: true, sessionAffinityFormat: "openrouter" },
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      defaultThinkingLevel: "low",
      enabledModels: ["scripted-test/scripted", "scripted-test/other"],
      packages: [],
      cacheWarming: "off",
      compaction: { enabled: false },
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: written.providers["scripted-test"].baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [model("scripted"), model("other")],
        },
      },
    }),
  );
}

test("a confirmed helper runs its first request on the chosen settings", async () => {
  test.setTimeout(180_000);
  const workspacePath = await makeLifecycleTaskWorktree("helper-settings");
  let release = () => {};
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  const rig = await startStopWorkRig({
    workspacePath,
    seed: seedThinkingModels,
    reply: (request) => {
      if (firstUser(request).includes(HELPER)) return { chunks: ["Working.", " Done."], pause };
      const spawn =
        userMessages(request).some((message) => message.includes("SPAWN")) &&
        !request.messages.some((message) => message.role === "tool");
      return spawn
        ? {
            tool: "create_child_thread",
            args: { prompt: PROMPT, model: "scripted-test/other", effort: "high" },
          }
        : { text: "Lead ok" };
    },
  });
  try {
    const { window, server } = rig;
    await waitForWorkspaceByPath(window, workspacePath);
    await startThreadFromSurface(window, { prompt: "SPAWN a helper." });
    const children = async () => (await getDesktopState(window)).childThreadLinks;

    const card = window.locator("[data-question-card]");
    await expect(card).toContainText("Start a helper on scripted-test/other at effort high?", {
      timeout: 60_000,
    });
    await expect(window.getByTestId("transcript")).toContainText(LAST_LINE);
    expect(await children()).toEqual([]);
    await window.screenshot({ path: test.info().outputPath("confirm-card.png") });
    await answerCard(window, "Confirm", undefined, card);
    await expect.poll(async () => (await children()).length).toBe(1);

    const helperRequest = () =>
      server.requests.find(
        (request) => firstUser(request).includes(HELPER) && request.toolNames.length > 1,
      );
    await expect.poll(() => Boolean(helperRequest()), { timeout: 30_000 }).toBe(true);
    expect(helperRequest()!.model).toBe("other");
    expect(helperRequest()!.reasoningEffort).toBe("high");

    const [child] = await children();
    await window.getByRole("button", { name: /^Expand children of / }).click();
    await window.locator(`.session-row[data-session-id="${child!.childSessionId}"]`).click();
    const badges = window.locator(
      ".model-selector > .model-selector__anchor > .model-selector__badge",
    );
    await expect(badges).toHaveText(["scripted-test:other", "high"]);
    await window.screenshot({ path: test.info().outputPath("helper-thread.png") });
    release();
    await expect
      .poll(() => sessionOf(window, childRef(child!)))
      .not.toMatchObject({
        status: "running",
      });
  } finally {
    await rig.close();
  }
});
