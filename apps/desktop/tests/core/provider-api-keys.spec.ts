import { createServer, type Server } from "node:http";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  setDeferredThreadTitleMode,
  startThreadFromSurface,
  type DesktopHarness,
} from "../helpers/electron-app";

interface Recorded {
  readonly path: string;
  readonly xApiKey: string | undefined;
}

/** Answers every request with HTTP 500 and records the API key header. */
async function startRecordingServer(): Promise<{
  readonly url: string;
  readonly requests: Recorded[];
  readonly close: () => Promise<void>;
}> {
  const requests: Recorded[] = [];
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      requests.push({
        path: (req.url ?? "").split("?")[0] ?? "",
        xApiKey: req.headers["x-api-key"] as string | undefined,
      });
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "test server" } }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no server address");
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

async function openProviders(window: Page): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Providers", exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText("Providers");
}

function providerRow(window: Page, name: RegExp): Locator {
  return window
    .getByTestId("settings-surface")
    .locator(".settings-row", { has: window.locator(".settings-row__title", { hasText: name }) });
}

const ANTHROPIC = /^Anthropic/;
const OPENAI = /^OpenAI$/;

async function openKeyDialog(window: Page, row: Locator): Promise<Locator> {
  await row.getByRole("button", { name: /^(Set API key|Manage)$/ }).click();
  const dialog = window.getByTestId("provider-api-key-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("input")).toHaveValue("");
  return dialog;
}

async function saveKey(window: Page, row: Locator, key: string): Promise<void> {
  const dialog = await openKeyDialog(window, row);
  await dialog.locator("input").fill(key);
  await dialog.getByRole("button", { name: /^(Set API key|Save key)$/ }).click();
  await expect(dialog).toHaveCount(0);
}

async function removeKey(window: Page, row: Locator): Promise<void> {
  const dialog = await openKeyDialog(window, row);
  await dialog.getByRole("button", { name: "Remove saved key" }).click();
  await expect(dialog).toHaveCount(0);
}

async function bodyHtml(window: Page): Promise<string> {
  return window.evaluate(() => document.documentElement.outerHTML);
}

async function filesUnder(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await filesUnder(path)));
    else if (entry.isFile()) found.push(path);
  }
  return found;
}

/** Files whose bytes contain `needle`, read as UTF-8 text. */
async function filesContaining(dirs: readonly string[], needle: string): Promise<string[]> {
  const hits: string[] = [];
  for (const dir of dirs) {
    for (const file of await filesUnder(dir)) {
      const size = (await stat(file).catch(() => undefined))?.size ?? 0;
      if (size === 0 || size > 200 * 1024 * 1024) continue;
      const bytes = await readFile(file).catch(() => undefined);
      if (bytes?.toString("utf8").includes(needle)) hits.push(file);
      else if (bytes?.toString("latin1").includes(needle)) hits.push(file);
    }
  }
  return hits;
}

function collectOutput(harness: DesktopHarness): string[] {
  const lines: string[] = [];
  const proc = harness.electronApp.process();
  proc.stdout?.on("data", (chunk: Buffer) => lines.push(chunk.toString("utf8")));
  proc.stderr?.on("data", (chunk: Buffer) => lines.push(chunk.toString("utf8")));
  return lines;
}

async function seedAnthropicServer(agentDir: string, serverUrl: string): Promise<void> {
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        anthropic: { baseUrl: serverUrl },
      },
    }),
  );
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "anthropic",
      defaultModel: "claude-haiku-4-5",
      enabledModels: ["anthropic/claude-haiku-4-5"],
      retry: { enabled: false },
      packages: [],
    }),
  );
}

async function selectedStatus(window: Page): Promise<string | undefined> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId)?.status;
}

async function sendAndSettle(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

test("a saved API key is in no file, log or window state", async () => {
  test.setTimeout(120_000);
  const anthropicKey = "sk-ant-api03-CANARY-7f3a9c41";
  const openaiKey = "sk-proj-CANARY-5be2d810";
  const server = await startRecordingServer();
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("provider-api-keys-canary");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await seedAnthropicServer(agentDir, server.url);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const output = collectOutput(harness);
  try {
    const window = await harness.firstWindow();
    await openProviders(window);
    await saveKey(window, providerRow(window, ANTHROPIC), anthropicKey);
    expect(await bodyHtml(window)).not.toContain("CANARY");
    expect(JSON.stringify(await getDesktopState(window))).not.toContain("CANARY");
    await saveKey(window, providerRow(window, OPENAI), openaiKey);
    expect(await bodyHtml(window)).not.toContain("CANARY");
    expect(JSON.stringify(await getDesktopState(window))).not.toContain("CANARY");

    await window.keyboard.press("Escape");
    await startThreadFromSurface(window, { prompt: "hello canary" });
    await expect.poll(() => server.requests.length, { timeout: 30_000 }).toBeGreaterThan(0);
    expect(server.requests[0]?.xApiKey).toBe(anthropicKey);
  } finally {
    await harness.close();
    await server.close();
  }
  expect(await filesContaining([userDataDir, agentDir], "CANARY")).toEqual([]);
  expect(output.join("")).not.toContain("CANARY");
  expect((await stat(join(userDataDir, "provider-api-keys"))).isFile()).toBe(true);
});

test("an API key in pi's auth file moves to secure storage at start", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("provider-api-keys-move");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const kept = {
    groq: { type: "api_key", key: "gsk-KEEPKEY-e5f6" },
    xai: { type: "api_key", key: "!echo cmd-key" },
  };
  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify({
      anthropic: { type: "api_key", key: "sk-ant-api03-MOVEDKEY-a1b2" },
      openai: { type: "api_key", key: "sk-proj-MOVEDKEY-c3d4" },
      ...kept,
    }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openProviders(window);
    await expect(providerRow(window, ANTHROPIC)).toContainText("API key ending in a1b2");
    await expect(providerRow(window, OPENAI)).toContainText("API key ending in c3d4");
    const auth = JSON.parse(await readFile(join(agentDir, "auth.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(auth).not.toHaveProperty("anthropic");
    expect(auth).not.toHaveProperty("openai");
    expect(auth.groq).toEqual(kept.groq);
    expect(auth.xai).toEqual(kept.xai);
  } finally {
    await harness.close();
  }
  expect(await filesContaining([userDataDir, agentDir], "MOVEDKEY")).toEqual([]);
});

test("settings adds, replaces and removes both keys and shows only the last 4 characters", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("provider-api-keys-settings");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openProviders(window);
    const surface = window.getByTestId("settings-surface");
    const anthropic = () => providerRow(window, ANTHROPIC);
    const openai = () => providerRow(window, OPENAI);
    await expect(anthropic()).not.toContainText("API key ending in");

    await saveKey(window, anthropic(), "sk-ant-api03-FIRSTKEY-1234");
    await expect(anthropic()).toContainText("API key ending in 1234");
    await saveKey(window, anthropic(), "sk-ant-api03-SECONDKEY-5678");
    await expect(anthropic()).toContainText("API key ending in 5678");
    await saveKey(window, openai(), "sk-proj-OPENAIKEY-9012");
    await expect(openai()).toContainText("API key ending in 9012");
    await removeKey(window, anthropic());
    await expect(anthropic()).not.toContainText("API key ending in");
    await expect(anthropic().getByRole("button", { name: "Set API key" })).toBeVisible();
    await expect(openai()).toContainText("API key ending in 9012");
    const text = await surface.innerText();
    for (const secret of ["FIRSTKEY", "SECONDKEY", "OPENAIKEY"]) {
      expect(text).not.toContain(secret);
      expect(await bodyHtml(window)).not.toContain(secret);
    }
  } finally {
    await harness.close();
  }
});

test("a key changed in Settings is what API threads send with, without a restart", async () => {
  test.setTimeout(120_000);
  const server = await startRecordingServer();
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("provider-api-keys-live");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await seedAnthropicServer(agentDir, server.url);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    // The thread title would be a second request to the fake server.
    const window = await harness.firstWindow();
    await setDeferredThreadTitleMode(harness);
    await openProviders(window);
    await saveKey(window, providerRow(window, ANTHROPIC), "sk-ant-api03-LIVEKEY-aaaa");
    await window.keyboard.press("Escape");
    await startThreadFromSurface(window, { prompt: "first" });
    await expect.poll(() => server.requests.length, { timeout: 30_000 }).toBe(1);
    expect(server.requests[0]?.xApiKey).toBe("sk-ant-api03-LIVEKEY-aaaa");
    await expect.poll(() => selectedStatus(window), { timeout: 30_000 }).toBe("failed");

    await openProviders(window);
    await saveKey(window, providerRow(window, ANTHROPIC), "sk-ant-api03-LIVEKEY-bbbb");
    await window.keyboard.press("Escape");
    await sendAndSettle(window, "second");
    await expect.poll(() => server.requests.length, { timeout: 30_000 }).toBe(2);
    expect(server.requests[1]?.xApiKey).toBe("sk-ant-api03-LIVEKEY-bbbb");
    await expect.poll(() => selectedStatus(window), { timeout: 30_000 }).toBe("failed");

    await openProviders(window);
    await removeKey(window, providerRow(window, ANTHROPIC));
    await window.keyboard.press("Escape");
    await sendAndSettle(window, "third");
    // With no key the model is unavailable, so the composer refuses the send before pi sees it.
    await expect(window.getByText("No models available").first()).toBeVisible({ timeout: 30_000 });
    await window.waitForTimeout(500);
    expect(server.requests).toHaveLength(2);
  } finally {
    await harness.close();
    await server.close();
  }
});

test("saving and removing a key keeps the plan sign-in, and signing out keeps the key", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("provider-api-keys-side-by-side");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const oauthEntry = {
    type: "oauth",
    access: "sk-ant-oat01-SIDEPLAN",
    refresh: "refresh-unused",
    expires: Date.now() + 86_400_000,
  };
  const seeded = JSON.stringify({ anthropic: oauthEntry });
  await writeFile(join(agentDir, "auth.json"), seeded);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const anthropicEntry = async () =>
    JSON.stringify(
      (JSON.parse(await readFile(join(agentDir, "auth.json"), "utf8")) as Record<string, unknown>)
        .anthropic,
    );
  const seededEntry = JSON.stringify(oauthEntry);
  try {
    const window = await harness.firstWindow();
    await openProviders(window);
    const row = () => providerRow(window, ANTHROPIC);
    await expect(row()).toContainText("OAuth");
    await saveKey(window, row(), "sk-ant-api03-SIDEKEY-4321");
    await expect(row()).toContainText("OAuth");
    await expect(row()).toContainText("API key ending in 4321");
    await expect(row().getByRole("button", { name: "Logout" })).toBeVisible();
    await expect(row().getByRole("button", { name: "Manage" })).toBeVisible();
    expect(await anthropicEntry()).toBe(seededEntry);

    await removeKey(window, row());
    await expect(row()).not.toContainText("API key ending in");
    expect(await anthropicEntry()).toBe(seededEntry);

    await saveKey(window, row(), "sk-ant-api03-SIDEKEY-4321");
    await expect(row()).toContainText("API key ending in 4321");
    expect(await anthropicEntry()).toBe(seededEntry);

    await row().getByRole("button", { name: "Logout" }).click();
    await expect(row()).toContainText("API key ending in 4321");
    await expect(row()).not.toContainText("OAuth");
    const auth = JSON.parse(await readFile(join(agentDir, "auth.json"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(auth).not.toHaveProperty("anthropic");
  } finally {
    await harness.close();
  }
});
