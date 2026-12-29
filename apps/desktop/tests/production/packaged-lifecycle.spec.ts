import { join, sep } from "node:path";
import { writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  desktopShortcut,
  getDesktopState,
  launchPackagedDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const OPENSPEC_SKILLS = [
  "openspec",
  "openspec-apply-change",
  "openspec-archive-change",
  "openspec-explore",
  "openspec-propose",
  "openspec-sync-specs",
  "openspec-update-change",
];

test("The packaged app loads the bundled lifecycle and its skills", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir("pi-gui-packaged-lifecycle-");
  const workspacePath = await makeWorkspace("packaged-lifecycle");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [] }), "utf8");
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const { isPackaged, resourcesPath } = await harness.electronApp.evaluate(({ app }) => ({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
    }));
    expect(isPackaged).toBe(true);

    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await window.keyboard.press(desktopShortcut(","));
    await window.getByRole("button", { name: "Skills and extensions", exact: true }).click();

    await window.getByRole("tab", { name: /Extensions/ }).click();
    const extensions = window.getByTestId("extensions-list");
    const piGuiTools = extensions.locator("section", {
      has: window.getByRole("heading", { name: /Built-in tools/ }),
    });
    await expect(piGuiTools.getByRole("switch", { name: "Enable Task lifecycle" })).toBeChecked();
    await expect(extensions.getByRole("switch", { name: /lifecycle/i })).toHaveCount(1);

    await window.getByRole("tab", { name: /Skills/ }).click();
    const skills = window.getByTestId("skills-list");
    const section = skills.locator("section", {
      has: window.getByRole("heading", { name: /Built-in skills/ }),
    });
    await expect(section).toBeVisible();
    const more = section.getByRole("button", { name: /Show \d+ more/ });
    if (await more.count()) await more.click();
    await expect(section.getByRole("switch")).toHaveCount(OPENSPEC_SKILLS.length);

    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.path === workspacePath);
    const runtime = workspace ? state.runtimeByWorkspace[workspace.id] : undefined;
    const lifecycle = runtime?.extensions.find(
      (entry) => entry.path === "<inline:pi-gui-lifecycle>",
    );
    expect(lifecycle?.enabled).toBe(true);
    expect(lifecycle?.diagnostics).toEqual([]);
    expect(lifecycle?.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["ask_user", "check_gate", "set_stage", "backlog_init"]),
    );

    const bundled = (runtime?.skills ?? []).filter((skill) => skill.source === "builtin");
    expect(bundled.map((skill) => skill.name).sort()).toEqual(OPENSPEC_SKILLS);
    const resources = resourcesPath.endsWith(sep) ? resourcesPath : `${resourcesPath}${sep}`;
    for (const skill of bundled) {
      expect(skill.filePath.startsWith(resources), skill.filePath).toBe(true);
    }
  } finally {
    await harness.close();
  }
});
