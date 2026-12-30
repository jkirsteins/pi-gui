import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  type DesktopHarness,
  type PiAppWindow,
} from "../helpers/electron-app";

const MESSAGE = "Settings cannot change while saved settings cannot be written.";
const BLOCKING_UI_STATE = '{"version":19,"composerDraftsBySession":5}';
const SCHEDULED_TASKS_EXTENSION = "<inline:pi-gui-scheduled-tasks>";

interface Fixture {
  readonly userDataDir: string;
  readonly agentDir: string;
  readonly workspacePath: string;
}

async function setUp(blocked: boolean): Promise<Fixture> {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("settings-save-blocked-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  if (blocked) await writeFile(join(userDataDir, "ui-state.json"), BLOCKING_UI_STATE);
  return { userDataDir, agentDir, workspacePath };
}

function launch(
  fixture: Fixture,
  options: { readonly withWorkspace: boolean; readonly bundled?: boolean },
): Promise<DesktopHarness> {
  return launchDesktop(fixture.userDataDir, {
    agentDir: fixture.agentDir,
    ...(options.withWorkspace ? { initialWorkspaces: [fixture.workspacePath] } : {}),
    scrubProviderEnv: true,
    testMode: "background",
    ...(options.bundled
      ? {
          envOverrides: {
            PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify({
              switchable: { url: "http://127.0.0.1:9/mcp" },
            }),
          },
        }
      : {}),
  });
}

async function addFolder(window: Page, path: string): Promise<void> {
  await window.evaluate(
    (workspacePath) => (globalThis.window as PiAppWindow).piApp!.addWorkspacePath(workspacePath),
    path,
  );
}

function row(window: Page, name: string): Locator {
  return window
    .getByTestId("settings-surface")
    .locator(`[data-testid="mcp-server-row"][data-server-name="${name}"]`);
}

async function openMcpSettings(window: Page): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "MCP servers", exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
}

test("a bundled mcp server switch is refused while saving is blocked and stays as it was after a restart", async () => {
  test.setTimeout(180_000);
  const fixture = await setUp(true);
  const first = await launch(fixture, { withWorkspace: false, bundled: true });
  try {
    const window = await first.firstWindow();
    await addFolder(window, fixture.workspacePath);
    await openMcpSettings(window);
    const toggle = row(window, "switchable").getByRole("switch", { name: "Enable switchable" });
    await expect(toggle).toBeChecked();
    await toggle.click();
    const alert = window.getByTestId("settings-surface").getByRole("alert");
    await expect(alert.locator(".action-error__message")).toHaveText(MESSAGE, { timeout: 10_000 });
    await expect(toggle).toBeChecked();
  } finally {
    await first.close();
  }
  expect(await readFile(join(fixture.userDataDir, "ui-state.json"), "utf8")).toBe(
    BLOCKING_UI_STATE,
  );

  const second = await launch(fixture, { withWorkspace: false, bundled: true });
  try {
    const window = await second.firstWindow();
    await addFolder(window, fixture.workspacePath);
    await openMcpSettings(window);
    await expect(
      row(window, "switchable").getByRole("switch", { name: "Enable switchable" }),
    ).toBeChecked();
  } finally {
    await second.close();
  }
});

test("the other app-state settings are refused while saving is blocked", async () => {
  test.setTimeout(180_000);
  const fixture = await setUp(true);
  const harness = await launch(fixture, { withWorkspace: false });
  try {
    const window = await harness.firstWindow();
    await addFolder(window, fixture.workspacePath);
    const workspaceId = (await getDesktopState(window)).workspaces[0]?.id;
    expect(workspaceId).toBeTruthy();

    const calls: Array<[string, (app: NonNullable<PiAppWindow["piApp"]>) => Promise<unknown>]> = [
      ["setThemeMode", (app) => app.setThemeMode("light")],
      ["setThemePresetId", (app) => app.setThemePresetId("nord")],
      ["setEnableTransparency", (app) => app.setEnableTransparency(true)],
      [
        "setNotificationPreferences",
        (app) => app.setNotificationPreferences({ backgroundFailure: false }),
      ],
      ["setTurnSlotSettings", (app) => app.setTurnSlotSettings({ cap: 3 })],
      ["setIntegratedTerminalShell", (app) => app.setIntegratedTerminalShell("/bin/sh")],
      ["setModelSettingsScopeMode", (app) => app.setModelSettingsScopeMode("per-repo")],
    ];
    for (const [name] of calls) {
      const message = await window.evaluate(
        async ({ name, workspaceId }) => {
          void workspaceId;
          const app = (globalThis.window as PiAppWindow).piApp as unknown as Record<
            string,
            (...args: unknown[]) => Promise<unknown>
          >;
          const args: Record<string, unknown[]> = {
            setThemeMode: ["light"],
            setThemePresetId: ["nord"],
            setEnableTransparency: [true],
            setNotificationPreferences: [{ backgroundFailure: false }],
            setTurnSlotSettings: [{ cap: 3 }],
            setIntegratedTerminalShell: ["/bin/sh"],
            setModelSettingsScopeMode: ["per-repo"],
          };
          try {
            await app[name]!(...args[name]!);
            return "resolved";
          } catch (error) {
            return error instanceof Error ? error.message : String(error);
          }
        },
        { name, workspaceId },
      );
      expect(message, name).toContain(MESSAGE);
    }

    const extension = await window.evaluate(
      ({ workspaceId, extensionId }) =>
        (globalThis.window as PiAppWindow).piApp!.setExtensionEnabled(
          workspaceId,
          extensionId,
          false,
        ),
      { workspaceId: workspaceId!, extensionId: SCHEDULED_TASKS_EXTENSION },
    );
    expect(extension.actionError).toBe(MESSAGE);

    const state = await getDesktopState(window);
    expect(state.themeMode).toBe("system");
    expect(state.themePresetId).toBe("default");
    expect(state.enableTransparency).toBe(false);
    expect(state.notificationPreferences.backgroundFailure).toBe(true);
    expect(state.turnSlotSettings.cap).toBe(5);
    expect(state.integratedTerminalShell).toBe("");
    expect(state.modelSettingsScopeMode).toBe("app-global");
    const listed = state.runtimeByWorkspace[workspaceId!]?.extensions.find(
      (entry) => entry.path === SCHEDULED_TASKS_EXTENSION || entry.id === SCHEDULED_TASKS_EXTENSION,
    );
    expect(listed?.enabled).toBe(true);
  } finally {
    await harness.close();
  }
  expect(await readFile(join(fixture.userDataDir, "ui-state.json"), "utf8")).toBe(
    BLOCKING_UI_STATE,
  );
});

test("with saving working, setting changes are saved and survive a restart", async () => {
  test.setTimeout(180_000);
  const fixture = await setUp(false);
  const first = await launch(fixture, { withWorkspace: true });
  try {
    const window = await first.firstWindow();
    const results = await window.evaluate(async () => {
      const app = (globalThis.window as PiAppWindow).piApp!;
      return [
        await app.setThemeMode("light"),
        await app.setThemePresetId("nord"),
        await app.setEnableTransparency(true),
        await app.setNotificationPreferences({ backgroundFailure: false }),
        await app.setTurnSlotSettings({ cap: 3 }),
        await app.setIntegratedTerminalShell("/bin/sh"),
        await app.setModelSettingsScopeMode("per-repo"),
      ].map((state) => state.actionError);
    });
    expect(results.every((error) => error === undefined)).toBe(true);
    const saved = JSON.parse(
      await readFile(join(fixture.userDataDir, "ui-state.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(saved).toMatchObject({
      themeMode: "light",
      themePresetId: "nord",
      enableTransparency: true,
      notificationPreferences: { backgroundFailure: false },
      turnSlots: { cap: 3 },
      integratedTerminalShell: "/bin/sh",
      modelSettingsScopeMode: "per-repo",
    });
  } finally {
    await first.close();
  }

  const second = await launch(fixture, { withWorkspace: true });
  try {
    const state = await getDesktopState(await second.firstWindow());
    expect(state.themeMode).toBe("light");
    expect(state.themePresetId).toBe("nord");
    expect(state.enableTransparency).toBe(true);
    expect(state.notificationPreferences.backgroundFailure).toBe(false);
    expect(state.turnSlotSettings.cap).toBe(3);
    expect(state.integratedTerminalShell).toBe("/bin/sh");
    expect(state.modelSettingsScopeMode).toBe("per-repo");
  } finally {
    await second.close();
  }
});

test("two transparency changes at once both fail when the save fails", async () => {
  test.skip(process.platform === "win32", "chmod does not make a folder read-only on Windows");
  test.setTimeout(180_000);
  const fixture = await setUp(false);
  const harness = await launch(fixture, { withWorkspace: true });
  let locked = false;
  try {
    const window = await harness.firstWindow();
    await getDesktopState(window);
    await chmod(fixture.userDataDir, 0o555);
    locked = true;
    const results = await window.evaluate(async () => {
      const app = (globalThis.window as PiAppWindow).piApp!;
      const settled = await Promise.allSettled([
        app.setEnableTransparency(true),
        app.setEnableTransparency(true),
      ]);
      return settled.map((result) => result.status);
    });
    expect(results).toEqual(["rejected", "rejected"]);
    expect((await getDesktopState(window)).enableTransparency).toBe(false);
  } finally {
    if (locked) await chmod(fixture.userDataDir, 0o755);
    await harness.close();
  }
});
