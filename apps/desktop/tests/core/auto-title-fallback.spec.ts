import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  startThreadViaIpc,
} from "../helpers/electron-app";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

const EXTENSION_PROVIDER = "ext-bridge";
const EXTENSION_MODEL = "ext-model";
const FIRST_PROMPT = "Rework the extension provider title flow";
const GENERATED_TITLE = "Fallback written title";
const THREAD_REPLY = "Extension model reply";

const MODEL_ENTRY = {
  reasoning: false,
  input: ["text"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128000,
  maxTokens: 4096,
};

/**
 * A desktop whose thread model comes from an extension-registered provider, the claude-bridge
 * situation, while `anthropic/claude-haiku-5-5` is routed to a separate scripted server and is
 * only usable when `fallbackHasCredentials` is set.
 */
async function launchWithExtensionProvider(options: { readonly fallbackHasCredentials: boolean }) {
  const threadServer = await startScriptedOpenAiServer(() => ({ text: THREAD_REPLY }));
  const titleServer = await startScriptedOpenAiServer(() => ({ text: GENERATED_TITLE }));
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("auto-title-fallback-workspace");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: [`${EXTENSION_PROVIDER}/${EXTENSION_MODEL}`],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: EXTENSION_PROVIDER,
      defaultModel: EXTENSION_MODEL,
      enabledModels: [`${EXTENSION_PROVIDER}/${EXTENSION_MODEL}`],
    }),
  );
  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify(
      options.fallbackHasCredentials
        ? { anthropic: { type: "api_key", key: "test-anthropic-key" } }
        : {},
    ),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        anthropic: {
          baseUrl: titleServer.baseUrl,
          api: "openai-completions",
          models: [{ id: "claude-haiku-5-5", name: "claude-haiku-5-5", ...MODEL_ENTRY }],
        },
      },
    }),
  );
  await mkdir(join(agentDir, "extensions"), { recursive: true });
  await writeFile(
    join(agentDir, "extensions", "ext-bridge.ts"),
    `export default async function providerExtension(pi) {
  pi.registerProvider(${JSON.stringify(EXTENSION_PROVIDER)}, {
    baseUrl: ${JSON.stringify(threadServer.baseUrl)},
    apiKey: "test-key",
    api: "openai-completions",
    models: [{ id: ${JSON.stringify(EXTENSION_MODEL)}, name: ${JSON.stringify(EXTENSION_MODEL)}, ...${JSON.stringify(MODEL_ENTRY)} }],
  });
}
`,
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const stderr: string[] = [];
  harness.electronApp.process().stderr?.on("data", (chunk: Buffer) => {
    stderr.push(chunk.toString("utf8"));
  });
  return {
    harness,
    stderr,
    titleServer,
    close: async () => {
      // Servers first: with open connections to them the app does not finish quitting.
      await threadServer.close();
      await titleServer.close();
      await harness.close();
    },
  };
}

test("an extension-provider thread gets a title from a fallback model", async () => {
  test.setTimeout(120_000);
  const { harness, titleServer, close } = await launchWithExtensionProvider({
    fallbackHasCredentials: true,
  });

  try {
    const window = await harness.firstWindow();
    await startThreadViaIpc(window, {
      prompt: FIRST_PROMPT,
      provider: EXTENSION_PROVIDER,
      modelId: EXTENSION_MODEL,
    });

    await expect(window.getByTestId("transcript")).toContainText(THREAD_REPLY);
    await expect(window.locator(".chat-header__title")).toHaveText(GENERATED_TITLE, {
      timeout: 30_000,
    });
    await expect(
      window.locator(".session-row__select", { hasText: GENERATED_TITLE }).first(),
    ).toBeVisible();
    await expect(window.locator(".session-row__select", { hasText: "New thread" })).toHaveCount(0);
    expect(titleServer.requests).toHaveLength(1);
    expect(
      titleServer.requests[0]?.messages.some(
        (message) => message.role === "user" && message.content.includes(FIRST_PROMPT),
      ),
    ).toBe(true);
  } finally {
    await close();
  }
});

test("without a usable title model the thread keeps the placeholder", async () => {
  test.setTimeout(120_000);
  const { harness, stderr, titleServer, close } = await launchWithExtensionProvider({
    fallbackHasCredentials: false,
  });

  try {
    const window = await harness.firstWindow();
    await startThreadViaIpc(window, {
      prompt: FIRST_PROMPT,
      provider: EXTENSION_PROVIDER,
      modelId: EXTENSION_MODEL,
    });

    await expect(window.getByTestId("transcript")).toContainText(THREAD_REPLY);
    await expect.poll(() => stderr.join(""), { timeout: 30_000 }).toContain("auto-title skipped");
    expect(stderr.join("")).toContain(
      `no usable title model (selected: ${EXTENSION_PROVIDER}/${EXTENSION_MODEL})`,
    );
    await expect(window.locator(".chat-header__title")).toHaveText("New thread");
    await expect(window.locator(".error-banner")).toHaveCount(0);
    expect(titleServer.requests).toHaveLength(0);
  } finally {
    await close();
  }
});
