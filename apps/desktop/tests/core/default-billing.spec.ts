import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  commitAllInGitRepo,
  createSessionViaIpc,
  getDesktopState,
  initGitRepo,
  makeUserDataDir,
  openNewThread,
  selectSession,
  startThreadFromSurface,
} from "../helpers/electron-app";
import {
  API,
  apiRequest,
  backToApp,
  expectRunEnded,
  openSettings,
  PLAN,
  removeKey,
  saveKey,
  send,
  setupBillingApp,
  type BillingApp,
} from "../helpers/anthropic-billing";

const THREAD_MODEL = "claude-haiku-4-5";

const defaultModel = (window: Page) =>
  window.getByRole("combobox", { name: "Default model", exact: true });

async function pickApiKeyDefault(window: Page): Promise<void> {
  await openSettings(window, "Models");
  await defaultModel(window).selectOption({ label: API });
  await expect(defaultModel(window).locator("option:checked")).toHaveText(API);
  await backToApp(window);
}

/**
 * One message sometimes sends two requests, so every request of the run is checked. Thread activity
 * summaries ask another model and are not a thread's request.
 */
async function expectApiKeyRequests(window: Page, app: BillingApp): Promise<void> {
  const ofThread = () => app.requests.filter((_, index) => app.models[index] === THREAD_MODEL);
  await expect.poll(() => ofThread().length, { timeout: 30_000 }).toBeGreaterThan(0);
  await expectRunEnded(window);
  for (const request of ofThread()) expect(request).toEqual(apiRequest);
  app.requests.length = 0;
  app.models.length = 0;
}

test("new threads bill to the default picked in Settings", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("default-billing", ["anthropic/claude-haiku-4-5"]);
  try {
    let { window } = await app.launch();
    await saveKey(window);
    await pickApiKeyDefault(window);

    ({ window } = await app.launch());
    await openSettings(window, "Models");
    await expect(defaultModel(window).locator("option:checked")).toHaveText(API);
    await backToApp(window);

    await startThreadFromSurface(window, { prompt: "from New thread" });
    await expectApiKeyRequests(window, app);

    await createSessionViaIpc(window, app.workspacePath, "made with createSession");
    await selectSession(window, "made with createSession");
    await send(window, "from createSession");
    await expectApiKeyRequests(window, app);
  } finally {
    await app.close();
  }
});

test("a worktree thread started with no model named bills to the default", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("default-billing-worktree", ["anthropic/claude-haiku-4-5"]);
  try {
    // Without OpenSpec the lifecycle setup card holds the first prompt.
    await mkdir(join(app.workspacePath, "openspec"), { recursive: true });
    await writeFile(join(app.workspacePath, "openspec", "config.yaml"), "schema: spec-driven\n");
    await initGitRepo(app.workspacePath);
    await commitAllInGitRepo(app.workspacePath, "init");
    const { window } = await app.launch();
    await saveKey(window);
    await pickApiKeyDefault(window);

    const rootWorkspaceId = (await getDesktopState(window)).selectedWorkspaceId;
    await window.evaluate(
      (id) =>
        globalThis.window.piApp!.startThread({
          rootWorkspaceId: id,
          environment: "worktree",
          prompt: "from a tool",
        }),
      rootWorkspaceId,
    );
    await expectApiKeyRequests(window, app);
  } finally {
    await app.close();
  }
});

test("a default whose API key is gone sends nothing", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("default-key-gone", ["anthropic/claude-haiku-4-5"]);
  try {
    const { window } = await app.launch();
    await saveKey(window);
    await pickApiKeyDefault(window);
    await removeKey(window);

    await openNewThread(window);
    await window.getByLabel("New thread prompt").fill("hello");
    await window.getByLabel("New thread prompt").press("Enter");
    await expect(
      window.getByTestId("model-onboarding-notice").or(window.getByRole("alert")),
    ).toContainText(
      "This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.",
    );
    await window.waitForTimeout(3_000);
    expect(app.requests).toHaveLength(0);
  } finally {
    await app.close();
  }
});

test("a default that cannot be saved is not shown as saved", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("default-unsaved", ["anthropic/claude-haiku-4-5"]);
  try {
    const { harness, window } = await app.launch();
    await saveKey(window);
    const userData = await harness.electronApp.evaluate(({ app }) => app.getPath("userData"));
    await openSettings(window, "Models");
    await expect(defaultModel(window).locator("option:checked")).toHaveText(PLAN);
    try {
      await chmod(userData, 0o555);
      await defaultModel(window).selectOption({ label: API });
      await expect(window.getByRole("alert")).toBeVisible();
      await expect(defaultModel(window).locator("option:checked")).toHaveText(PLAN);
    } finally {
      await chmod(userData, 0o755);
    }
  } finally {
    await app.close();
  }
});

test("a worktree start ignores a default only the root folder has", async () => {
  test.setTimeout(150_000);
  const app = await setupBillingApp("default-root-only", [
    "anthropic/claude-haiku-4-5",
    "anthropic/claude-opus-5-5",
  ]);
  try {
    await mkdir(join(app.workspacePath, "openspec"), { recursive: true });
    await writeFile(join(app.workspacePath, "openspec", "config.yaml"), "schema: spec-driven\n");
    await initGitRepo(app.workspacePath);
    await commitAllInGitRepo(app.workspacePath, "init");
    const { window } = await app.launch();
    await saveKey(window);
    await pickApiKeyDefault(window);
    // Untracked, so a new worktree does not have it.
    await mkdir(join(app.workspacePath, ".pi"), { recursive: true });
    await writeFile(
      join(app.workspacePath, ".pi", "settings.json"),
      JSON.stringify({ defaultProvider: "anthropic", defaultModel: "claude-opus-5-5" }),
    );

    const rootWorkspaceId = (await getDesktopState(window)).selectedWorkspaceId;
    await window.evaluate(
      (id) =>
        globalThis.window.piApp!.startThread({
          rootWorkspaceId: id,
          environment: "worktree",
          prompt: "from a tool",
        }),
      rootWorkspaceId,
    );
    await expect.poll(() => app.requests.length, { timeout: 30_000 }).toBeGreaterThan(0);
    expect(app.models[0]).toBe(THREAD_MODEL);
    expect(app.requests[0]).toEqual(apiRequest);
  } finally {
    await app.close();
  }
});

test("a lifecycle thread runs on its role model when the default's key is gone", async () => {
  test.setTimeout(150_000);
  // A signed-in `claude` offers the Claude bridge's models.
  const bin = await makeUserDataDir();
  await writeFile(join(bin, "claude"), `#!/bin/sh\necho '{"loggedIn": true}'\nexit 0\n`);
  await chmod(join(bin, "claude"), 0o755);
  const app = await setupBillingApp(
    "default-role-model",
    ["anthropic/claude-haiku-4-5", "claude-bridge/claude-opus-5-6"],
    {
      envOverrides: {
        PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin`,
        PI_APP_TEST_EXACT_PATH: "1",
        PI_APP_TEST_CLAUDE_BRIDGE: "1",
      },
    },
  );
  try {
    await mkdir(join(app.workspacePath, "openspec"), { recursive: true });
    await writeFile(join(app.workspacePath, "openspec", "config.yaml"), "schema: spec-driven\n");
    await initGitRepo(app.workspacePath);
    await commitAllInGitRepo(app.workspacePath, "init");
    let { window } = await app.launch();
    await saveKey(window);
    await pickApiKeyDefault(window);
    await removeKey(window);

    const rootWorkspaceId = (await getDesktopState(window)).selectedWorkspaceId;
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).runtimeByWorkspace[rootWorkspaceId]?.models.some(
            (model) => model.providerId === "claude-bridge" && model.available,
          ),
        { timeout: 30_000 },
      )
      .toBe(true);
    // As New thread does without a pick: the default goes along as the model.
    await window.evaluate(
      (id) =>
        globalThis.window.piApp!.startThread({
          rootWorkspaceId: id,
          environment: "worktree",
          prompt: "hello",
          provider: "anthropic",
          modelId: "claude-haiku-4-5",
          billing: "api",
        }),
      rootWorkspaceId,
    );
    const thread = async () =>
      (await getDesktopState(window)).workspaces
        .filter((workspace) => workspace.kind === "worktree")
        .flatMap((workspace) => workspace.sessions)[0];
    await expect
      .poll(async () => (await thread())?.config?.modelId, { timeout: 30_000 })
      .toBe("claude-opus-5-6");
    expect((await thread())?.config?.provider).toBe("claude-bridge");
    await window.waitForTimeout(3_000);
    expect(app.models).not.toContain(THREAD_MODEL);

    // After a restart only the worktree thread's folder is loaded, and it starts one in the root.
    const firstThread = (await getDesktopState(window)).workspaces.find(
      (w) => w.kind === "worktree",
    )!;
    await window.evaluate((target) => globalThis.window.piApp!.selectSession(target), {
      workspaceId: firstThread.id,
      sessionId: firstThread.sessions[0]!.id,
    });
    await expect
      .poll(async () => (await getDesktopState(window)).selectedWorkspaceId)
      .toBe(firstThread.id);
    ({ window } = await app.launch({ folder: false }));
    const bridgeReady = async () =>
      Object.entries((await getDesktopState(window)).runtimeByWorkspace)
        .filter(([, r]) => r.models.some((m) => m.providerId === "claude-bridge" && m.available))
        .map(([id]) => id);
    await expect.poll(bridgeReady, { timeout: 30_000 }).toEqual([firstThread.id]);
    await window.evaluate(
      (id) =>
        globalThis.window.piApp!.startThread({
          rootWorkspaceId: id,
          environment: "worktree",
          prompt: "second",
        }),
      rootWorkspaceId,
    );
    const second = async () =>
      (await getDesktopState(window)).workspaces
        .filter((w) => w.kind === "worktree" && w.id !== firstThread.id)
        .flatMap((w) => w.sessions)[0];
    await expect
      .poll(async () => (await second())?.config?.modelId, { timeout: 30_000 })
      .toBe("claude-opus-5-6");
  } finally {
    await app.close();
  }
});
