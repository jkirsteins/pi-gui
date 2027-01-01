import { createServer, type Server } from "node:http";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  setDeferredThreadTitleMode,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "./electron-app";

export const KEY = "sk-ant-api03-TESTKEY1111";
export const PLAN_TOKEN = "sk-ant-oat01-TESTPLAN";
export const PLAN = "Anthropic - Haiku 4.5 (latest) - Plan";
export const API = "Anthropic - Haiku 4.5 (latest) - API key";

export interface Recorded {
  readonly xApiKey: string | undefined;
  readonly authorization: string | undefined;
}

export interface BillingApp {
  readonly requests: Recorded[];
  /** The model each request asked for, in the order of `requests`. */
  readonly models: string[];
  readonly workspacePath: string;
  readonly userDataDir: string;
  /** Without `folder` the app starts with no folder argument, on the projects it knows. */
  readonly launch: (options?: {
    readonly folder?: boolean;
  }) => Promise<{ harness: DesktopHarness; window: Page }>;
  readonly close: () => Promise<void>;
}

/**
 * A plan sign-in in auth.json and a fake Anthropic server that answers every request with 500.
 * With `empty`, the profile has no credential and no default model.
 */
export async function setupBillingApp(
  name: string,
  enabledModels: readonly string[],
  {
    empty = false,
    envOverrides,
  }: { readonly empty?: boolean; readonly envOverrides?: Readonly<Record<string, string>> } = {},
): Promise<BillingApp> {
  const requests: Recorded[] = [];
  const models: string[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      models.push(String((JSON.parse(body || "{}") as { model?: unknown }).model));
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
      ...(empty ? {} : { defaultProvider: "anthropic", defaultModel: "claude-haiku-4-5" }),
      enabledModels,
      retry: { enabled: false },
      packages: [],
    }),
  );
  await writeFile(
    join(agentDir, "auth.json"),
    JSON.stringify(
      empty
        ? {}
        : {
            anthropic: {
              type: "oauth",
              access: PLAN_TOKEN,
              refresh: "refresh-unused",
              expires: Date.now() + 86_400_000,
            },
          },
    ),
  );

  let running: DesktopHarness | undefined;
  return {
    requests,
    models,
    workspacePath,
    userDataDir,
    launch: async ({ folder = true } = {}) => {
      await running?.close();
      running = await launchDesktop(userDataDir, {
        agentDir,
        initialWorkspaces: folder ? [workspacePath] : [],
        scrubProviderEnv: true,
        testMode: "background",
        ...(envOverrides ? { envOverrides: { ...envOverrides } } : {}),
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

export async function openSettings(window: Page, section: "Providers" | "Models"): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: section, exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText(section);
}

export async function backToApp(window: Page): Promise<void> {
  await window.getByRole("button", { name: "Back to app", exact: true }).click();
  await expect(window.getByTestId("settings-surface")).toHaveCount(0);
}

export function anthropicRow(window: Page): Locator {
  return window.getByTestId("settings-surface").locator(".settings-row", {
    has: window.locator(".settings-row__title", { hasText: /^Anthropic/ }),
  });
}

export async function openKeyDialog(window: Page): Promise<Locator> {
  await anthropicRow(window)
    .getByRole("button", { name: /^(Set API key|Manage)$/ })
    .click();
  const dialog = window.getByTestId("provider-api-key-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function saveKey(window: Page): Promise<void> {
  await openSettings(window, "Providers");
  const dialog = await openKeyDialog(window);
  await dialog.locator("input").fill(KEY);
  await dialog.getByRole("button", { name: /^(Set API key|Save key)$/ }).click();
  await expect(dialog).toHaveCount(0);
  await backToApp(window);
}

export async function removeKey(window: Page): Promise<void> {
  await openSettings(window, "Providers");
  const dialog = await openKeyDialog(window);
  await dialog.getByRole("button", { name: "Remove saved key" }).click();
  await expect(dialog).toHaveCount(0);
  await backToApp(window);
}

export async function selectedSession(window: Page) {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
  return workspace?.sessions.find((entry) => entry.id === state.selectedSessionId);
}

/** The fake server's 500 ends each run as failed. */
export async function expectRunEnded(window: Page): Promise<void> {
  await expect
    .poll(async () => (await selectedSession(window))?.status, { timeout: 30_000 })
    .toBe("failed");
}

export async function send(window: Page, text: string): Promise<void> {
  const composer = window.getByTestId("composer");
  await composer.fill(text);
  await composer.press("Enter");
}

export async function expectRequests(requests: Recorded[], count: number): Promise<void> {
  await expect.poll(() => requests.length, { timeout: 30_000 }).toBe(count);
}

export const planRequest = { xApiKey: undefined, authorization: `Bearer ${PLAN_TOKEN}` };
export const apiRequest = { xApiKey: KEY, authorization: undefined };
