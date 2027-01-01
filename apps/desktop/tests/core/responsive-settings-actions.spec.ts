import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  desktopShortcut,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCalls,
  releaseMainIpc,
  seedAgentDir,
  seedGpt5Model,
  slowMainIpc,
  waitForMainIpcCalls,
  type DesktopHarness,
} from "../helpers/electron-app";
import { recordShown, timeToShow } from "../helpers/shown-timing";

const proofDir = process.env.PI_APP_RESPONSIVE_PROOF_DIR;

async function captureProof(window: Page, filename: string): Promise<void> {
  if (!proofDir) return;
  await mkdir(proofDir, { recursive: true });
  await window.screenshot({ path: join(proofDir, filename) });
}

async function launchWith(workspaces: readonly string[]) {
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [...workspaces],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  return { harness, window };
}

const alertUnder = (row: Locator): Locator =>
  row.locator("xpath=following-sibling::*[1][@role='alert']");

async function hold(harness: DesktopHarness, channel: string, failWith?: string) {
  await slowMainIpc(harness, { channels: [channel], hold: true, failWith });
}

async function openSettingsSection(window: Page, section: string) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: section, exact: true }).click();
}

test("a theme change shows at once and a failure restores the old theme", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-theme")]);
  try {
    await openSettingsSection(window, "Appearance");
    const group = window.getByRole("radiogroup", { name: "Theme" });
    const dark = group.getByRole("radio", { name: "Dark" });
    const light = group.getByRole("radio", { name: "Light" });
    await expect(group.getByRole("radio", { name: "System" })).toBeChecked();

    await hold(harness, desktopIpc.setThemeMode);
    await dark.check({ force: true });
    await waitForMainIpcCalls(harness, desktopIpc.setThemeMode, 1);
    await expect(dark).toBeChecked();
    await expect(group).toHaveAttribute("aria-busy", "true");
    await expect(group.getByRole("status", { name: /^Saving theme/ })).toBeVisible();
    await captureProof(window, "settings-indicator.png");
    expect((await getDesktopState(window)).themeMode).toBe("system");

    await releaseMainIpc(harness, desktopIpc.setThemeMode);
    await expect(group.getByRole("status")).toHaveCount(0);
    await expect(dark).toBeChecked();
    expect((await getDesktopState(window)).themeMode).toBe("dark");

    await hold(harness, desktopIpc.setThemeMode, "forced theme failure");
    await light.check({ force: true });
    await waitForMainIpcCalls(harness, desktopIpc.setThemeMode, 1);
    await expect(light).toBeChecked();

    await releaseMainIpc(harness, desktopIpc.setThemeMode);
    await expect(dark).toBeChecked();
    const alert = alertUnder(group);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced theme failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    await expect(dark).toBeChecked();
    expect((await getDesktopState(window)).themeMode).toBe("dark");
    await captureProof(window, "settings-alert.png");
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(alertUnder(group)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a model scope change shows progress, runs once and keeps the saved value on failure", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-scope")]);
  try {
    await openSettingsSection(window, "General");
    const row = window.locator(".settings-row", { hasText: "Model settings scope" });
    const perRepo = row.getByRole("button", { name: "Per repo" });
    const appGlobal = row.getByRole("button", { name: "App global" });
    await expect(appGlobal).toHaveAttribute("aria-pressed", "true");

    await hold(harness, desktopIpc.setModelSettingsScopeMode);
    const shown = await timeToShow(perRepo, "true");
    await perRepo.click();
    expect(await shown()).toBeLessThan(150);
    await waitForMainIpcCalls(harness, desktopIpc.setModelSettingsScopeMode, 1);
    await expect(perRepo).toBeEnabled();
    await expect(appGlobal).toBeEnabled();
    await expect(row).toHaveAttribute("aria-busy", "true");
    await expect(row.getByRole("status", { name: /^Saving model scope/ })).toBeVisible();

    await releaseMainIpc(harness, desktopIpc.setModelSettingsScopeMode);
    await expect(row).not.toHaveAttribute("aria-busy", "true");
    await expect(perRepo).toHaveAttribute("aria-pressed", "true");
    expect(await readMainIpcCalls(harness, desktopIpc.setModelSettingsScopeMode)).toBe(1);

    await hold(harness, desktopIpc.setModelSettingsScopeMode, "forced scope failure");
    await appGlobal.click();
    await waitForMainIpcCalls(harness, desktopIpc.setModelSettingsScopeMode, 1);
    await expect(appGlobal).toHaveAttribute("aria-pressed", "true");

    await releaseMainIpc(harness, desktopIpc.setModelSettingsScopeMode);
    await expect(perRepo).toHaveAttribute("aria-pressed", "true");
    const alert = alertUnder(row);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced scope failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    expect((await getDesktopState(window)).modelSettingsScopeMode).toBe("per-repo");
  } finally {
    await harness.close();
  }
});

test("detecting endpoint models shows progress, runs once and shows its error in the dialog", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await launchWith([await makeWorkspace("responsive-probe")]);
  try {
    await openSettingsSection(window, "Providers");
    await window.getByRole("button", { name: "Add endpoint", exact: true }).click();
    const dialog = window.getByTestId("custom-endpoint-dialog");
    await dialog.getByLabel("Provider ID").fill("held-models");
    await dialog.getByLabel("Base URL").fill("http://localhost:9/v1");

    await hold(harness, desktopIpc.probeCustomProviderModels, "forced probe failure");
    const detect = dialog.getByRole("button", { name: "Detect models", exact: true });
    await detect.click();
    await waitForMainIpcCalls(harness, desktopIpc.probeCustomProviderModels, 1);
    const detecting = dialog.getByRole("button", { name: /^Detecting/ });
    await detecting.click({ force: true });
    await expect(detecting).toBeDisabled();
    await expect(detecting).toHaveAttribute("aria-busy", "true");
    await expect(dialog.getByRole("status", { name: /^Detecting models/ })).toBeVisible();
    expect(await readMainIpcCalls(harness, desktopIpc.probeCustomProviderModels)).toBe(1);

    await releaseMainIpc(harness, desktopIpc.probeCustomProviderModels);
    const alert = dialog.getByRole("alert").filter({ hasText: "forced probe failure" });
    await expect(alert).toBeVisible();
    await expect(alert).not.toContainText("Error invoking remote method");
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: "forced probe failure" })).toHaveCount(
      0,
    );
  } finally {
    await harness.close();
  }
});

test("a skill switch shows progress on its own row and a failure shows under that row", async () => {
  test.setTimeout(90_000);
  const workspacePath = await makeWorkspace("responsive-skills");
  for (const name of ["alpha-skill", "beta-skill"]) {
    await mkdir(join(workspacePath, ".agents", "skills", name), { recursive: true });
    await writeFile(
      join(workspacePath, ".agents", "skills", name, "SKILL.md"),
      `# ${name}\n\nUse this skill for ${name}.\n`,
      "utf8",
    );
  }
  const { harness, window } = await launchWith([workspacePath]);
  try {
    await window.keyboard.press(desktopShortcut(","));
    await expect(window.getByTestId("settings-surface")).toBeVisible();
    await window.getByRole("button", { name: "Skills and extensions", exact: true }).click();
    await expect(window.getByTestId("skills-list")).toContainText("Alpha Skill");
    const alphaRow = window.locator(".resource-row", { hasText: "Alpha Skill" });
    const betaRow = window.locator(".resource-row", { hasText: "Beta Skill" });
    const alphaSwitch = alphaRow.getByRole("switch", { name: "Enable Alpha Skill" });
    const betaSwitch = betaRow.getByRole("switch", { name: "Enable Beta Skill" });
    await expect(alphaSwitch).toBeChecked();
    await expect(betaSwitch).toBeChecked();

    await hold(harness, desktopIpc.setSkillEnabled);
    for (const control of [alphaSwitch, betaSwitch]) {
      const shown = await timeToShow(control, "false");
      await control.click();
      expect(await shown()).toBeLessThan(150);
    }
    await waitForMainIpcCalls(harness, desktopIpc.setSkillEnabled, 2);
    const alphaValues = await recordShown(alphaSwitch);
    const betaValues = await recordShown(betaSwitch);
    await window.waitForTimeout(2_000);
    expect(new Set(await alphaValues())).toEqual(new Set(["false"]));
    expect(new Set(await betaValues())).toEqual(new Set(["false"]));
    for (const row of [alphaRow, betaRow]) {
      await expect(row).toHaveAttribute("aria-busy", "true");
      await expect(row.getByRole("status", { name: /^Turning skill off/ })).toBeVisible();
    }
    await expect(alphaSwitch).toBeEnabled();
    await expect(betaSwitch).toBeEnabled();

    await releaseMainIpc(harness, desktopIpc.setSkillEnabled);
    await expect(alphaRow).not.toHaveAttribute("aria-busy", "true");
    await expect(betaRow).not.toHaveAttribute("aria-busy", "true");
    await expect(alphaSwitch).not.toBeChecked();
    await expect(betaSwitch).not.toBeChecked();

    await hold(harness, desktopIpc.setSkillEnabled, "forced skill failure");
    await alphaSwitch.click();
    await waitForMainIpcCalls(harness, desktopIpc.setSkillEnabled, 1);
    await expect(alphaSwitch).toBeChecked();
    await releaseMainIpc(harness, desktopIpc.setSkillEnabled);
    await expect(alphaSwitch).not.toBeChecked();
    const alert = alertUnder(alphaRow);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced skill failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    await expect(betaSwitch).not.toBeChecked();
    await expect(alertUnder(betaRow)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

async function seededHarness(name: string, enabledModels: string[]) {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir, { enabledModels });
  await seedGpt5Model(agentDir);
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { existing: { command: "existing-server" } } }),
  );
  const workspacePath = await makeWorkspace(name);
  await mkdir(join(workspacePath, ".pi", "extensions"), { recursive: true });
  await writeFile(
    join(workspacePath, ".pi", "extensions", "demo-extension.ts"),
    "export default function demo() {}\n",
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  return { harness, window: await harness.firstWindow() };
}

/** Changes a control while main holds and then fails the change: it shows the new value, then the old. */
async function changeAndFail(
  harness: DesktopHarness,
  channel: string,
  control: Locator,
  row: Locator,
  change: { readonly from: string; readonly to: string; readonly act: () => Promise<unknown> },
) {
  const read = () =>
    control.evaluate((element) =>
      element instanceof HTMLSelectElement
        ? element.value
        : String((element as HTMLInputElement).checked),
    );
  await expect.poll(read).toBe(change.from);
  await hold(harness, channel, "forced setting failure");
  const shown = await timeToShow(control, change.to);
  await change.act();
  expect(await shown(), channel).toBeLessThan(150);
  await waitForMainIpcCalls(harness, channel, 1);
  await expect(control).toBeEnabled();
  expect(await read()).toBe(change.to);
  await releaseMainIpc(harness, channel);
  await expect.poll(read).toBe(change.from);
  await expect(alertUnder(row)).toContainText("forced setting failure");
}

const toggle = (control: Locator, from: boolean) => ({
  from: String(from),
  to: String(!from),
  act: () => control.click(),
});

test("every other setting shows its new value at once and goes back on failure", async () => {
  test.setTimeout(150_000);
  const { harness, window } = await seededHarness("responsive-every", [
    "openai/gpt-5",
    "openai/gpt-4o",
  ]);
  try {
    await openSettingsSection(window, "Skills and extensions");
    await window.getByRole("tab", { name: /^Extensions/ }).click();
    const extensionRow = window.locator(".resource-row", { hasText: /demo.extension/i });
    const extensionSwitch = extensionRow.getByRole("switch");
    await changeAndFail(
      harness,
      desktopIpc.setExtensionEnabled,
      extensionSwitch,
      extensionRow,
      toggle(extensionSwitch, true),
    );

    await window.getByRole("button", { name: "General", exact: true }).click();
    const commandsSwitch = window.getByRole("switch", { name: "Enable skill slash commands" });
    await changeAndFail(
      harness,
      desktopIpc.setEnableSkillCommands,
      commandsSwitch,
      window.locator(".settings-row", { has: commandsSwitch }),
      toggle(commandsSwitch, true),
    );
    if (process.platform === "darwin") {
      const phoneSwitch = window.getByRole("switch", { name: "Phone access", exact: true });
      await changeAndFail(
        harness,
        desktopIpc.setPhoneAccessEnabled,
        phoneSwitch,
        window.locator(".settings-row", { has: phoneSwitch }),
        toggle(phoneSwitch, false),
      );
    }

    await window.getByRole("button", { name: "MCP servers", exact: true }).click();
    const codemode = window.getByRole("switch", { name: "Code mode always on" });
    await expect(codemode).toBeEnabled();
    await changeAndFail(
      harness,
      desktopIpc.setCodemodeAlwaysOn,
      codemode,
      window.locator(".settings-row", { has: codemode }),
      toggle(codemode, false),
    );
    const serverRow = window.locator('[data-testid="mcp-server-row"][data-server-name="existing"]');
    const serverSwitch = serverRow.getByRole("switch", { name: "Enable existing" });
    await changeAndFail(
      harness,
      desktopIpc.setMcpServerEnabled,
      serverSwitch,
      serverRow,
      toggle(serverSwitch, true),
    );

    await window.getByRole("button", { name: "Models", exact: true }).click();
    const defaultModel = window.getByRole("combobox", { name: "Default model" });
    await changeAndFail(
      harness,
      desktopIpc.setDefaultModel,
      defaultModel,
      window.locator(".settings-row", { has: defaultModel }),
      {
        from: "openai:gpt-5:api",
        to: "openai:gpt-4o:api",
        act: () => defaultModel.selectOption("openai:gpt-4o:api"),
      },
    );
    const reasoning = window.getByRole("combobox", { name: "Reasoning" });
    await changeAndFail(
      harness,
      desktopIpc.setDefaultThinkingLevel,
      reasoning,
      window.locator(".settings-row", { has: reasoning }),
      { from: "medium", to: "high", act: () => reasoning.selectOption("high") },
    );
    const modelSwitch = window.getByRole("switch", {
      name: "Enable GPT-4o (OpenAI - API key)",
      exact: true,
    });
    await changeAndFail(
      harness,
      desktopIpc.setScopedModelPatterns,
      modelSwitch,
      window.locator(".settings-section__header", { hasText: "Enabled models" }),
      toggle(modelSwitch, true),
    );
  } finally {
    await harness.close();
  }
});

test("an mcp switch does not flip back before its list is read again", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await seededHarness("responsive-mcp", ["openai/gpt-5"]);
  try {
    await openSettingsSection(window, "MCP servers");
    const row = window.locator('[data-testid="mcp-server-row"][data-server-name="existing"]');
    const control = row.getByRole("switch", { name: "Enable existing" });
    await expect(control).toBeChecked();

    await hold(harness, desktopIpc.listMcpServers);
    const values = await recordShown(control);
    await control.click();
    await waitForMainIpcCalls(harness, desktopIpc.listMcpServers, 1);
    await expect(row).not.toHaveAttribute("aria-busy", "true");
    await window.waitForTimeout(500);
    await expect(control).not.toBeChecked();
    await releaseMainIpc(harness, desktopIpc.listMcpServers);
    await window.waitForTimeout(500);
    await expect(control).not.toBeChecked();
    const shown = await values();
    expect(shown.slice(shown.indexOf("false")).filter((value) => value !== "false")).toEqual([]);
    expect(shown).toContain("false");
  } finally {
    await harness.close();
  }
});

test("an mcp switch that fails after leaving and coming back shows the saved value", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await seededHarness("responsive-mcp-remount", ["openai/gpt-5"]);
  try {
    await openSettingsSection(window, "MCP servers");
    const row = window.locator('[data-testid="mcp-server-row"][data-server-name="existing"]');
    const control = row.getByRole("switch", { name: "Enable existing" });
    await expect(control).toBeChecked();

    await hold(harness, desktopIpc.setMcpServerEnabled, "forced mcp failure");
    await control.click();
    await waitForMainIpcCalls(harness, desktopIpc.setMcpServerEnabled, 1);
    await expect(control).not.toBeChecked();
    await window.getByRole("button", { name: "General", exact: true }).click();
    await window.getByRole("button", { name: "MCP servers", exact: true }).click();
    await expect(row).toBeVisible();
    await expect(control).not.toBeChecked();

    await releaseMainIpc(harness, desktopIpc.setMcpServerEnabled);
    await expect(control).toBeChecked();
    await expect(alertUnder(row)).toContainText("forced mcp failure");
  } finally {
    await harness.close();
  }
});

test("two quick changes to the enabled models keep both", async () => {
  test.setTimeout(90_000);
  const { harness, window } = await seededHarness("responsive-enabled", [
    "openai/gpt-5",
    "openai/gpt-4o",
    "openai/gpt-4.1",
  ]);
  try {
    await openSettingsSection(window, "Models");
    const modelSwitch = (model: string) =>
      window.getByRole("switch", { name: `Enable ${model} (OpenAI - API key)`, exact: true });
    const first = modelSwitch("GPT-5");
    const second = modelSwitch("GPT-4o");
    await expect(first).toBeChecked();
    await expect(second).toBeChecked();

    await hold(harness, desktopIpc.setScopedModelPatterns);
    await first.click();
    await second.click();
    await waitForMainIpcCalls(harness, desktopIpc.setScopedModelPatterns, 2);
    await expect(first).not.toBeChecked();
    await expect(second).not.toBeChecked();
    await releaseMainIpc(harness, desktopIpc.setScopedModelPatterns);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.runtimeByWorkspace[state.selectedWorkspaceId]?.settings.enabledModelPatterns;
      })
      .toEqual(["openai/gpt-4.1"]);
    await expect(first).not.toBeChecked();
    await expect(second).not.toBeChecked();
  } finally {
    await harness.close();
  }
});
