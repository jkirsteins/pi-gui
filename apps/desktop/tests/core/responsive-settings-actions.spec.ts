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
  slowMainIpc,
  waitForMainIpcCalls,
  type DesktopHarness,
} from "../helpers/electron-app";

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
    await perRepo.click();
    await perRepo.click({ force: true });
    await waitForMainIpcCalls(harness, desktopIpc.setModelSettingsScopeMode, 1);
    await expect(row).toHaveAttribute("aria-busy", "true");
    await expect(row.getByRole("status", { name: /^Saving model scope/ })).toBeVisible();
    await expect(perRepo).toBeDisabled();
    await expect(appGlobal).toBeDisabled();
    await expect(appGlobal).toHaveAttribute("aria-pressed", "true");
    expect(await readMainIpcCalls(harness, desktopIpc.setModelSettingsScopeMode)).toBe(1);

    await releaseMainIpc(harness, desktopIpc.setModelSettingsScopeMode);
    await expect(perRepo).toHaveAttribute("aria-pressed", "true");

    await hold(harness, desktopIpc.setModelSettingsScopeMode, "forced scope failure");
    await appGlobal.click();
    await waitForMainIpcCalls(harness, desktopIpc.setModelSettingsScopeMode, 1);
    await expect(perRepo).toHaveAttribute("aria-pressed", "true");

    await releaseMainIpc(harness, desktopIpc.setModelSettingsScopeMode);
    await expect(perRepo).toHaveAttribute("aria-pressed", "true");
    const alert = alertUnder(row);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced scope failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    await expect(perRepo).toHaveAttribute("aria-pressed", "true");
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
    await alphaSwitch.click();
    await alphaSwitch.click({ force: true });
    await betaSwitch.click();
    await waitForMainIpcCalls(harness, desktopIpc.setSkillEnabled, 2);
    for (const row of [alphaRow, betaRow]) {
      await expect(row).toHaveAttribute("aria-busy", "true");
      await expect(row.getByRole("status", { name: /^Turning skill off/ })).toBeVisible();
    }
    await expect(alphaSwitch).toBeChecked();
    await expect(alphaSwitch).toBeDisabled();
    await expect(betaSwitch).toBeChecked();
    await expect(betaSwitch).toBeDisabled();
    expect(await readMainIpcCalls(harness, desktopIpc.setSkillEnabled)).toBe(2);

    await releaseMainIpc(harness, desktopIpc.setSkillEnabled);
    await expect(alphaSwitch).not.toBeChecked();
    await expect(betaSwitch).not.toBeChecked();

    await hold(harness, desktopIpc.setSkillEnabled, "forced skill failure");
    await alphaSwitch.click();
    await waitForMainIpcCalls(harness, desktopIpc.setSkillEnabled, 1);
    await releaseMainIpc(harness, desktopIpc.setSkillEnabled);
    await expect(alphaSwitch).not.toBeChecked();
    const alert = alertUnder(alphaRow);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced skill failure");
    await expect(alert).not.toContainText("Error invoking remote method");
    await expect(alphaSwitch).not.toBeChecked();
    await expect(betaSwitch).not.toBeChecked();
    await expect(alertUnder(betaRow)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
