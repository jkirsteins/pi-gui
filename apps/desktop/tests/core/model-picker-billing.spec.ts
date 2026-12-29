import { createServer, type Server } from "node:http";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  seedAgentDir,
  setDeferredThreadTitleMode,
  startThreadFromSurface,
  waitForWorkspaceByPath,
  type DesktopHarness,
  expectDefaultLine,
} from "../helpers/electron-app";

const KEY = "sk-ant-api03-TESTKEY1111";
const PLAN_TOKEN = "sk-ant-oat01-TESTPLAN";
const PLAN = "Anthropic - Haiku 4.5 (latest) - Plan";
const API = "Anthropic - Haiku 4.5 (latest) - API key";

interface Recorded {
  readonly xApiKey: string | undefined;
  readonly authorization: string | undefined;
}

interface Setup {
  readonly requests: Recorded[];
  readonly launch: () => Promise<{ harness: DesktopHarness; window: Page }>;
  readonly close: () => Promise<void>;
}

/** A plan sign-in in auth.json and a fake Anthropic server that answers every request with 500. */
async function setup(name: string, enabledModels: readonly string[]): Promise<Setup> {
  const requests: Recorded[] = [];
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      requests.push({
        xApiKey: req.headers["x-api-key"] as string | undefined,
        authorization: req.headers.authorization,
      });
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "test server" } }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no server address");

  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace(name);
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({ providers: { anthropic: { baseUrl: `http://127.0.0.1:${address.port}` } } }),
  );
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "anthropic",
      defaultModel: "claude-haiku-4-5",
      enabledModels,
      retry: { enabled: false },
      packages: [],
    }),
  );
  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify({
      anthropic: {
        type: "oauth",
        access: PLAN_TOKEN,
        refresh: "refresh-unused",
        expires: Date.now() + 86_400_000,
      },
    }),
  );

  let running: DesktopHarness | undefined;
  return {
    requests,
    launch: async () => {
      await running?.close();
      running = await launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: [workspacePath],
        scrubProviderEnv: true,
        testMode: "background",
      });
      const window = await running.firstWindow();
      await waitForWorkspaceByPath(window, workspacePath);
      // The thread title would be a second request to the fake server.
      await setDeferredThreadTitleMode(running);
      return { harness: running, window };
    },
    close: async () => {
      await running?.close();
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

async function openSettings(window: Page, section: "Providers" | "Models"): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: section, exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText(section);
}

async function backToApp(window: Page): Promise<void> {
  await window.getByRole("button", { name: "Back to app", exact: true }).click();
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

function anthropicRow(window: Page): Locator {
  return window.getByTestId("settings-surface").locator(".settings-row", {
    has: window.locator(".settings-row__title", { hasText: /^Anthropic/ }),
  });
}

async function openKeyDialog(window: Page): Promise<Locator> {
  await anthropicRow(window)
    .getByRole("button", { name: /^(Set API key|Manage)$/ })
    .click();
  const dialog = window.getByTestId("provider-api-key-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

async function saveKey(window: Page): Promise<void> {
  await openSettings(window, "Providers");
  const dialog = await openKeyDialog(window);
  await dialog.locator("input").fill(KEY);
  await dialog.getByRole("button", { name: /^(Set API key|Save key)$/ }).click();
  await expect(dialog).toHaveCount(0);
  await backToApp(window);
}

async function removeKey(window: Page): Promise<void> {
  await openSettings(window, "Providers");
  const dialog = await openKeyDialog(window);
  await dialog.getByRole("button", { name: "Remove saved key" }).click();
  await expect(dialog).toHaveCount(0);
  await backToApp(window);
}

/** The model button of the composer on screen; the thinking button is the second badge. */
function modelButton(window: Page): Locator {
  return window.locator(".model-selector__badge").first();
}

async function openPicker(window: Page): Promise<Locator> {
  await modelButton(window).click();
  const dropdown = window.locator(".model-selector__dropdown");
  await expect(dropdown).toBeVisible();
  return dropdown;
}

function pickerGroup(window: Page, dropdown: Locator, title: string): Locator {
  return dropdown.locator("> div", {
    has: window.getByText(title, { exact: true }),
  });
}

async function pickModel(window: Page, group: string): Promise<void> {
  const dropdown = await openPicker(window);
  await pickerGroup(window, dropdown, group).getByRole("button", { name: /Haiku/ }).click();
}

async function selectedSession(window: Page) {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId);
}

/** The fake server's 500 ends each run as failed. */
async function expectRunEnded(window: Page): Promise<void> {
  await expect
    .poll(async () => (await selectedSession(window))?.status, { timeout: 30_000 })
    .toBe("failed");
}

async function send(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

async function expectRequests(requests: Recorded[], count: number): Promise<void> {
  await expect.poll(() => requests.length, { timeout: 30_000 }).toBe(count);
}

const planRequest = { xApiKey: undefined, authorization: `Bearer ${PLAN_TOKEN}` };
const apiRequest = { xApiKey: KEY, authorization: undefined };

test("a thread started on the API key bills to the API key from its first request", async () => {
  test.setTimeout(120_000);
  const app = await setup("billing-start", ["anthropic/claude-haiku-4-5"]);
  try {
    const { window } = await app.launch();
    await saveKey(window);
    await openNewThread(window);
    await expect(modelButton(window)).toHaveText("Default");
    await pickModel(window, "Anthropic - API key");
    await expect(modelButton(window)).toHaveText(API);
    await startThreadFromSurface(window, { prompt: "hello" });
    await expectRequests(app.requests, 1);
    expect(app.requests[0]).toEqual(apiRequest);
    await expect(modelButton(window)).toHaveText(API);
  } finally {
    await app.close();
  }
});

test("a thread switched to the API key stays on it after a restart", async () => {
  test.setTimeout(150_000);
  const app = await setup("billing-switch", ["anthropic/claude-haiku-4-5"]);
  try {
    let { window } = await app.launch();
    await saveKey(window);
    await startThreadFromSurface(window, { prompt: "first" });
    await expectRequests(app.requests, 1);
    expect(app.requests[0]).toEqual(planRequest);
    await expectRunEnded(window);
    await expectDefaultLine(window, PLAN);

    await pickModel(window, "Anthropic - API key");
    await expect(modelButton(window)).toHaveText(API);
    await send(window, "second");
    await expectRequests(app.requests, 2);
    expect(app.requests[1]).toEqual(apiRequest);
    await expectRunEnded(window);
    await expect(modelButton(window)).toHaveText(API);
    const threadId = (await selectedSession(window))?.id;

    ({ window } = await app.launch());
    await expect.poll(async () => (await selectedSession(window))?.id).toBe(threadId);
    await expect(modelButton(window)).toHaveText(API);
    await send(window, "third");
    await expectRequests(app.requests, 3);
    expect(app.requests[2]).toEqual(apiRequest);
  } finally {
    await app.close();
  }
});

test("removing the API key leaves an API key thread on its choice with a notice", async () => {
  test.setTimeout(120_000);
  const app = await setup("billing-removed", ["anthropic/claude-haiku-4-5"]);
  try {
    const { window } = await app.launch();
    await saveKey(window);
    await openNewThread(window);
    await pickModel(window, "Anthropic - API key");
    await startThreadFromSurface(window, { prompt: "hello" });
    await expectRequests(app.requests, 1);
    await expectRunEnded(window);

    await removeKey(window);
    await expect(window.getByTestId("model-onboarding-notice")).toContainText(
      "This thread bills to an API key, but no Anthropic API key is set. Add one under Settings > Providers.",
    );
    await expect(modelButton(window)).toHaveText(API);
    const dropdown = await openPicker(window);
    await expect(dropdown).toContainText("Anthropic - Plan");
    await expect(dropdown).not.toContainText("Anthropic - API key");
    await window.keyboard.press("Escape");
    await send(window, "again");
    await window.waitForTimeout(3_000);
    expect(app.requests).toHaveLength(1);
    await expect(modelButton(window)).toHaveText(API);
  } finally {
    await app.close();
  }
});

test("the same model name shows on every desktop surface", async () => {
  test.setTimeout(150_000);
  const app = await setup("billing-names", [
    "anthropic/claude-haiku-4-5",
    "anthropic/claude-sonnet-4-6",
  ]);
  const noInternalIds = async (text: Locator) => {
    await expect(text).not.toContainText(/anthropic:|anthropic\/|claude-haiku/);
  };
  try {
    const { window } = await app.launch();
    await saveKey(window);
    await startThreadFromSurface(window, { prompt: "hello" });
    await expectRequests(app.requests, 1);
    await expectRunEnded(window);
    const transcript = window.getByTestId("transcript");

    await window.getByTestId("composer").fill("/model");
    const menu = window.getByTestId("slash-options-menu");
    await expect(menu.getByRole("button", { name: PLAN })).toBeVisible();
    await noInternalIds(menu);
    await menu.getByRole("button", { name: API }).click();
    await expect(transcript).toContainText(`Model set to ${API}`);

    await send(window, "/status");
    await expect(transcript).toContainText(`Model ${API}`);

    await window.keyboard.press(desktopShortcut("K"));
    const palette = window.getByTestId("command-palette");
    await window.getByTestId("command-palette-input").fill("Switch model");
    await palette.getByRole("option", { name: /Switch model/ }).click();
    await window.getByTestId("command-palette-input").fill("Haiku");
    await expect(palette.getByRole("option")).toHaveText([
      new RegExp(PLAN.replace(/[()]/g, "\\$&")),
      /Haiku 4\.5 \(latest\) - API key/,
    ]);
    await noInternalIds(palette);
    await window.keyboard.press("Escape");

    await openSettings(window, "Models");
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toContainText(PLAN);
    const row = surface.locator(".model-row", {
      has: window.locator(".settings-row__title", { hasText: "Haiku 4.5 (latest)" }),
    });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Anthropic - Plan, API key");
    await row.getByRole("switch").click();
    await expect(surface.locator(".settings-warning")).toContainText(PLAN);
    await noInternalIds(surface);
    await backToApp(window);

    await openNewThread(window);
    const notice = window.getByTestId("model-onboarding-notice");
    await expect(notice).toContainText(PLAN);
    await noInternalIds(notice);
  } finally {
    await app.close();
  }
});
