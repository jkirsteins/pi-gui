import { chmod, mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchPackagedDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const toolsPackage = JSON.parse(
  readFileSync(join(__dirname, "../../bundled-tools/package.json"), "utf8"),
) as { dependencies: Record<string, string> };

test("the packaged app carries the pinned openspec and backlog for its platform", async () => {
  test.setTimeout(120_000);
  const openspecPin = toolsPackage.dependencies["@fission-ai/openspec"];
  const backlogPin = toolsPackage.dependencies["backlog.md"];
  expect(openspecPin).toMatch(/^\d+\.\d+\.\d+$/);
  expect(backlogPin).toMatch(/^\d+\.\d+\.\d+$/);

  const userDataDir = await makeUserDataDir("pi-gui-packaged-bundled-tools-");
  const workspacePath = await makeWorkspace("packaged-bundled-tools");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
  });

  try {
    const packaged = await harness.electronApp.evaluate(() => {
      const fs = process.mainModule!.require("node:fs") as typeof import("node:fs");
      const path = process.mainModule!.require("node:path") as typeof import("node:path");
      const modules = path.join(process.resourcesPath, "tools", "node_modules");
      const version = (...parts: string[]) =>
        (
          JSON.parse(fs.readFileSync(path.join(modules, ...parts, "package.json"), "utf8")) as {
            version: string;
          }
        ).version;
      const { execFileSync } = process.mainModule!.require(
        "node:child_process",
      ) as typeof import("node:child_process");
      const os = process.platform === "win32" ? "windows" : process.platform;
      return {
        openspecRuns: execFileSync(
          process.execPath,
          [path.join(modules, "@fission-ai", "openspec", "bin", "openspec.js"), "--version"],
          {
            encoding: "utf8",
            env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", OPENSPEC_NO_UPDATE_CHECK: "1" },
          },
        ).trim(),
        backlogRuns: execFileSync(
          path.join(
            modules,
            `backlog.md-${os}-${process.arch}`,
            process.platform === "win32" ? "backlog.exe" : "backlog",
          ),
          ["--version"],
          { encoding: "utf8" },
        ).trim(),
        openspec: version("@fission-ai", "openspec"),
        backlog: version("backlog.md"),
        platformPackages: fs.readdirSync(modules).filter((name) => name.startsWith("backlog.md-")),
        platform: process.platform,
        arch: process.arch,
      };
    });
    expect(packaged.openspecRuns).toBe(openspecPin);
    expect(packaged.backlogRuns).toBe(backlogPin);
    expect(packaged.openspec).toBe(openspecPin);
    expect(packaged.backlog).toBe(backlogPin);
    const os = packaged.platform === "win32" ? "windows" : packaged.platform;
    expect(packaged.platformPackages).toEqual([`backlog.md-${os}-${packaged.arch}`]);
  } finally {
    await harness.close();
  }
});

test("a thread runs the bundled openspec and backlog before other copies on PATH", async () => {
  test.setTimeout(120_000);
  const openspecPin = toolsPackage.dependencies["@fission-ai/openspec"];
  const backlogPin = toolsPackage.dependencies["backlog.md"];

  const userDataDir = await makeUserDataDir("pi-gui-packaged-bundled-path-");
  const workspacePath = await makeWorkspace("packaged-bundled-path");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const standIns = join(userDataDir, "stand-ins");
  await mkdir(standIns, { recursive: true });
  for (const name of ["openspec", "backlog"]) {
    const file = join(standIns, name);
    await writeFile(file, "#!/bin/sh\necho stand-in\nexit 1\n", "utf8");
    await chmod(file, 0o755);
  }
  const harness = await launchPackagedDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    scrubProviderEnv: true,
    testMode: "background",
    envOverrides: {
      PATH: [standIns, "/usr/bin", "/bin"].join(delimiter),
      PI_APP_TEST_EXACT_PATH: "1",
      PI_APP_TEST_BUNDLED_TOOLS: "1",
    },
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await createNamedThread(window, "Bundled tools");
    const composer = window.getByTestId("composer");
    await composer.fill("!openspec --version && backlog --version");
    await composer.press("Enter");

    const card = window.getByTestId("shell-card");
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute("data-state", "success", { timeout: 30_000 });
    await expect(card).toHaveAttribute("data-exit-code", "0");
    const output = (await card.getByTestId("shell-card-output").textContent()) ?? "";
    expect(output).toContain(openspecPin);
    expect(output).toContain(backlogPin);
    expect(output).not.toContain("stand-in");
  } finally {
    await harness.close();
  }
});
