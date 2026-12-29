import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { desktopIpc } from "../../contracts/ipc";
import {
  createNamedThread,
  desktopShortcut,
  installIpcInvokeControl,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  readMainIpcCallArgs,
  releaseMainIpc,
  seedAgentDir,
  slowMainIpc,
  waitForMainIpcCalls,
  waitForMainIpcReplies,
  waitForRendererToApplyReplies,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

/** A tiny stdio MCP server; connecting writes `<markerDir>/initialized.txt`. */
const MCP_SERVER_FIXTURE = resolve(
  __dirname,
  "../../../../packages/pi-sdk-driver/test/fixtures/mcp-stdio-server.mjs",
);

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
}

async function openMcpSettings(window: Page) {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "MCP servers", exact: true }).click();
  await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
}

test("adds, switches and removes an MCP server from Settings, editing mcp.json in place", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-settings-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const mcpPath = join(agentDir, "mcp.json");
  const existing = {
    command: "existing-server",
    args: ["--port", "1"],
    env: { EXISTING_SECRET: "do-not-show-this" },
    exposure: "direct",
  };
  await writeFile(
    mcpPath,
    `${JSON.stringify({ autoEnableCodemode: true, mcpServers: { existing } }, null, 4)}\n`,
  );
  await mkdir(join(workspacePath, ".pi"), { recursive: true });
  await writeFile(
    join(workspacePath, ".pi", "mcp.json"),
    JSON.stringify({ mcpServers: { "project-docs": { url: "http://127.0.0.1:9/mcp" } } }),
  );
  const markerDir = join(userDataDir, "mcp-markers");

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    const row = (name: string) =>
      surface.locator(`[data-testid="mcp-server-row"][data-server-name="${name}"]`);

    await expect(row("existing")).toContainText("existing-server --port 1");
    await expect(row("project-docs")).toContainText("This project · http://127.0.0.1:9/mcp");
    await expect(row("project-docs").getByRole("button", { name: "Remove" })).toHaveCount(0);
    await expect(surface).not.toContainText("do-not-show-this");

    await surface.getByLabel("Server name").fill("fixture");
    await surface.getByLabel("Server description").fill("Writes marker files");
    await surface.getByLabel("Server command").fill(process.execPath);
    await surface.getByLabel("Server arguments").fill(`"${MCP_SERVER_FIXTURE}" "${markerDir}"`);
    await surface.getByRole("button", { name: "Add server", exact: true }).click();
    await expect(row("fixture")).toContainText("Writes marker files");
    await expect(surface.getByLabel("Server name")).toHaveValue("");
    await expect(surface.getByLabel("Server description")).toHaveValue("");

    const afterAdd = await readJson(mcpPath);
    expect(afterAdd).toEqual({
      autoEnableCodemode: true,
      mcpServers: {
        existing,
        fixture: {
          command: process.execPath,
          args: [MCP_SERVER_FIXTURE, markerDir],
          description: "Writes marker files",
        },
      },
    });

    // pi would skip one of two servers whose names differ only by "-" and "_".
    await surface.getByLabel("Server name").fill("project_docs");
    await surface.getByLabel("Server command").fill("node");
    await surface.getByRole("button", { name: "Add server", exact: true }).click();
    await expect(surface).toContainText('An MCP server named "project-docs" already exists');
    await expect(row("project_docs")).toHaveCount(0);
    await surface.getByLabel("Server name").fill("");
    await surface.getByLabel("Server command").fill("");
    expect(await readFile(mcpPath, "utf8")).toMatch(/^ {4}"autoEnableCodemode"/m);

    // Settings connects to the server itself to read its state; only a marker written after
    // that proves the thread starts it.
    await expect(row("fixture").getByTestId("mcp-server-state")).toHaveAttribute(
      "data-state",
      "connected",
    );
    await rm(join(markerDir, "initialized.txt"), { force: true });

    // A thread starts the servers in mcp.json, the same file terminal pi reads.
    await createNamedThread(window, "MCP thread");
    await expect.poll(() => existsSync(join(markerDir, "initialized.txt"))).toBe(true);
    await openMcpSettings(window);

    const fixtureSwitch = row("fixture").getByRole("switch", { name: "Enable fixture" });
    await expect(fixtureSwitch).toBeChecked();
    await fixtureSwitch.click();
    await expect(fixtureSwitch).not.toBeChecked();
    await expect(fixtureSwitch).toBeEnabled();
    await expect
      .poll(async () => (await readJson(mcpPath)).mcpServers)
      .toEqual({
        existing,
        fixture: {
          command: process.execPath,
          args: [MCP_SERVER_FIXTURE, markerDir],
          description: "Writes marker files",
          enabled: false,
        },
      });

    await fixtureSwitch.click();
    await expect(fixtureSwitch).toBeChecked();
    await expect(fixtureSwitch).toBeEnabled();
    await expect
      .poll(async () => (await readJson(mcpPath)).mcpServers)
      .toEqual({
        existing,
        fixture: {
          command: process.execPath,
          args: [MCP_SERVER_FIXTURE, markerDir],
          description: "Writes marker files",
        },
      });

    const projectSwitch = row("project-docs").getByRole("switch", { name: "Enable project-docs" });
    await projectSwitch.click();
    await expect(projectSwitch).not.toBeChecked();
    await expect(projectSwitch).toBeEnabled();
    await expect
      .poll(() => readJson(join(workspacePath, ".pi", "mcp.json")))
      .toEqual({
        mcpServers: { "project-docs": { url: "http://127.0.0.1:9/mcp", enabled: false } },
      });

    // Remove asks first, and says when the entry holds settings the list never shows.
    const declined = window.waitForEvent("dialog").then(async (dialog) => {
      const message = dialog.message();
      await dialog.dismiss();
      return message;
    });
    await row("existing").getByRole("button", { name: "Remove" }).click();
    expect(await declined).toContain(
      "hidden settings (environment variables, headers, sign-in config) are deleted too",
    );
    await expect(row("existing")).toBeVisible();
    expect((await readJson(mcpPath)).mcpServers).toEqual({
      existing,
      fixture: {
        command: process.execPath,
        args: [MCP_SERVER_FIXTURE, markerDir],
        description: "Writes marker files",
      },
    });

    const accepted = window.waitForEvent("dialog").then(async (dialog) => {
      const message = dialog.message();
      await dialog.accept();
      return message;
    });
    await row("fixture").getByRole("button", { name: "Remove" }).click();
    expect(await accepted).toBe(
      'Remove MCP server "fixture"? pi in the terminal stops using it too.',
    );
    await expect(row("fixture")).toHaveCount(0);
    expect(await readJson(mcpPath)).toEqual({
      autoEnableCodemode: true,
      mcpServers: { existing },
    });

    const codemodeSwitch = surface.getByRole("switch", { name: "Code mode always on" });
    await expect(codemodeSwitch).not.toBeChecked();
    await codemodeSwitch.click();
    await expect(codemodeSwitch).toBeChecked();
    await expect(codemodeSwitch).toBeEnabled();
    await expect
      .poll(async () => (await readJson(join(agentDir, "settings.json"))).defaultTools)
      .toEqual(["+codemode"]);
    await codemodeSwitch.click();
    await expect(codemodeSwitch).not.toBeChecked();
    await expect(codemodeSwitch).toBeEnabled();
    await expect
      .poll(async () => (await readJson(join(agentDir, "settings.json"))).defaultTools)
      .toBeUndefined();
  } finally {
    await harness.close();
  }
});

test("rejects a server Settings cannot run and leaves mcp.json alone", async () => {
  test.setTimeout(60_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-settings-invalid-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const mcpPath = join(agentDir, "mcp.json");

  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    // The copy names the file this app really uses, here the test's own agent directory.
    await expect(surface.getByTestId("mcp-servers-empty")).toContainText(mcpPath);
    await expect(surface).toContainText(`Saved to ${mcpPath}.`);
    await expect(surface.getByTestId("mcp-servers-empty")).toContainText("/mcp");

    await surface.getByLabel("Server name").fill("local-file");
    await surface.getByRole("group", { name: "Server type" }).getByText("URL").click();
    await surface.getByLabel("Server URL").fill("file:///etc/passwd");
    await surface.getByRole("button", { name: "Add server", exact: true }).click();
    await expect(surface).toContainText("MCP server URL must be a valid http:// or https:// URL");
    await expect(surface.getByLabel("Server name")).toHaveValue("local-file");
    expect(existsSync(mcpPath)).toBe(false);

    // pi in the terminal adds a server while the app is in the background; focus shows it.
    await writeFile(mcpPath, JSON.stringify({ mcpServers: { terminal: { command: "added" } } }));
    await harness.electronApp.evaluate(({ BrowserWindow }) => {
      for (const win of BrowserWindow.getAllWindows()) win.emit("focus");
    });
    await expect(
      surface.locator('[data-testid="mcp-server-row"][data-server-name="terminal"]'),
    ).toContainText("added");
    await expect(surface.getByTestId("mcp-servers-empty")).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

const alertUnder = (row: Locator): Locator =>
  row.locator("xpath=following-sibling::*[1][@role='alert']");

test("removing a global server leaves its project namesake idle", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-shadowed-workspace");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { shadowed: { command: "nocmdglobal", enabled: false } } }),
  );
  await mkdir(join(workspacePath, ".pi"), { recursive: true });
  await writeFile(
    join(workspacePath, ".pi", "mcp.json"),
    JSON.stringify({ mcpServers: { shadowed: { command: "nocmdproject", enabled: false } } }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    const globalRow = surface.locator('[data-testid="mcp-server-row"]', {
      hasText: "nocmdglobal",
    });
    const projectRow = surface.locator('[data-testid="mcp-server-row"]', {
      hasText: "nocmdproject",
    });
    await expect(globalRow).toBeVisible();
    await expect(projectRow).toBeVisible();

    await slowMainIpc(harness, {
      channels: [desktopIpc.removeMcpServer],
      hold: true,
      failWith: "forced global removal failure",
    });
    const accepted = window.waitForEvent("dialog").then((dialog) => dialog.accept());
    await globalRow.getByRole("button", { name: "Remove" }).click();
    await accepted;
    await waitForMainIpcCalls(harness, desktopIpc.removeMcpServer, 1);
    await expect(globalRow).toHaveAttribute("aria-busy", "true");
    await expect(projectRow).not.toHaveAttribute("aria-busy", /.*/);
    await expect(projectRow.getByRole("switch", { name: "Enable shadowed" })).toBeEnabled();

    await releaseMainIpc(harness, desktopIpc.removeMcpServer);
    const alert = alertUnder(globalRow);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced global removal failure");
    await expect(alertUnder(projectRow)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("an add that settles after a folder switch keeps the new folder's draft", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspaceA = await makeWorkspace("mcp-draft-a");
  const workspaceB = await makeWorkspace("mcp-draft-b");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspaceA, workspaceB],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    const stateA = await waitForWorkspaceByPath(window, workspaceA);
    const stateB = await waitForWorkspaceByPath(window, workspaceB);
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    const picker = surface.getByLabel("Workspace", { exact: true });
    await picker.selectOption(stateA.id);
    const name = surface.getByLabel("Server name");
    await name.fill("added_in_a");
    await surface.getByLabel("Server command").fill("/usr/bin/true");

    await slowMainIpc(harness, { channels: [desktopIpc.addMcpServer], hold: true });
    await surface.getByRole("button", { name: "Add server", exact: true }).click();
    await waitForMainIpcCalls(harness, desktopIpc.addMcpServer, 1);
    await expect(name).toBeDisabled();
    await picker.selectOption(stateB.id);
    await expect(name).toBeEnabled();
    await name.fill("unsent_draft_b");

    await releaseMainIpc(harness, desktopIpc.addMcpServer);
    await waitForMainIpcReplies(harness, desktopIpc.addMcpServer, 1);
    await waitForRendererToApplyReplies(window);
    await expect(
      surface.locator('[data-testid="mcp-server-row"]', { hasText: "added_in_a" }),
    ).toBeVisible();
    await expect(name).toHaveValue("unsent_draft_b");
  } finally {
    await harness.close();
  }
});

test("a skipped second add sends no refresh", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-skipped-add");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    await surface.getByLabel("Server name").fill("held_add");
    await surface.getByLabel("Server command").fill("/usr/bin/true");

    await slowMainIpc(harness, {
      channels: [desktopIpc.addMcpServer, desktopIpc.refreshMcpStatus],
      hold: true,
    });
    try {
      await surface
        .getByRole("button", { name: "Add server", exact: true })
        .evaluate((element: HTMLElement) => {
          element.click();
          element.click();
        });
      await waitForMainIpcCalls(harness, desktopIpc.addMcpServer, 1);
      await waitForRendererToApplyReplies(window);
      expect(await readMainIpcCallArgs(harness, desktopIpc.addMcpServer)).toHaveLength(1);
      const refreshes = await readMainIpcCallArgs(harness, desktopIpc.refreshMcpStatus);
      expect(
        refreshes.filter((args) => args[2] === "check-again" || args[1] === "check-again"),
      ).toEqual([]);
    } finally {
      await releaseMainIpc(harness, desktopIpc.addMcpServer);
      await releaseMainIpc(harness, desktopIpc.refreshMcpStatus);
    }
  } finally {
    await harness.close();
  }
});

test("a check again whose read fails shows the error under its row", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-read-error");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { listed: { command: "nocmd", enabled: false } } }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    const button = surface.getByRole("button", { name: "Check again", exact: true });
    await expect(button).toBeEnabled();
    await installIpcInvokeControl(harness, desktopIpc.refreshMcpStatus, {
      mode: "replace",
      replacement: {
        workspaceId: workspace.id,
        checking: false,
        signIns: [],
        readError: "forced read failure",
      },
    });
    await button.click();
    const row = surface.locator(".settings-row", {
      has: window.getByRole("button", { name: "Check again", exact: true }),
    });
    const alert = alertUnder(row);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced read failure");
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(alertUnder(row)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a cancel shown on two same-named rows runs once and shows on the row that started it", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-cancel-namesake");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { shadowed: { command: "nocmdglobal", enabled: false } } }),
  );
  await mkdir(join(workspacePath, ".pi"), { recursive: true });
  await writeFile(
    join(workspacePath, ".pi", "mcp.json"),
    JSON.stringify({ mcpServers: { shadowed: { command: "nocmdproject", enabled: false } } }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    await expect(surface.getByRole("button", { name: "Check again", exact: true })).toBeEnabled();
    const globalRow = surface.locator('[data-testid="mcp-server-row"]', {
      hasText: "nocmdglobal",
    });
    const projectRow = surface.locator('[data-testid="mcp-server-row"]', {
      hasText: "nocmdproject",
    });

    await harness.electronApp.evaluate(
      ({ BrowserWindow }, { channel, id }) => {
        BrowserWindow.getAllWindows()[0]?.webContents.send(channel, {
          workspaceId: id,
          checking: false,
          signIns: [{ name: "shadowed", phase: "starting" }],
        });
      },
      { channel: desktopIpc.mcpStatusChanged, id: workspace.id },
    );
    const globalCancel = globalRow.getByRole("button", { name: "Cancel", exact: true });
    const projectCancel = projectRow.getByRole("button", { name: "Cancel", exact: true });
    await expect(globalCancel).toBeVisible();
    await expect(projectCancel).toBeVisible();

    await slowMainIpc(harness, {
      channels: [desktopIpc.cancelMcpSignIn],
      hold: true,
      failWith: "forced cancel failure",
    });
    await globalCancel.click();
    await waitForMainIpcCalls(harness, desktopIpc.cancelMcpSignIn, 1);
    await expect(projectCancel).toBeDisabled();
    await projectCancel.click({ force: true });
    await expect(projectRow).not.toHaveAttribute("aria-busy", /.*/);
    await expect(projectRow.getByRole("status")).toHaveCount(0);
    await expect(globalRow).toHaveAttribute("aria-busy", "true");

    await releaseMainIpc(harness, desktopIpc.cancelMcpSignIn);
    await waitForRendererToApplyReplies(window);
    expect(await readMainIpcCallArgs(harness, desktopIpc.cancelMcpSignIn)).toHaveLength(1);
    const alert = alertUnder(globalRow);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced cancel failure");
    await expect(alertUnder(projectRow)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("a failed cancel's error stays under its row after a section switch", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("mcp-cancel-switch");
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  await writeFile(
    join(agentDir, "mcp.json"),
    JSON.stringify({ mcpServers: { shadowed: { command: "nocmdglobal", enabled: false } } }),
  );
  await mkdir(join(workspacePath, ".pi"), { recursive: true });
  await writeFile(
    join(workspacePath, ".pi", "mcp.json"),
    JSON.stringify({ mcpServers: { shadowed: { command: "nocmdproject", enabled: false } } }),
  );
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });
  try {
    const window = await harness.firstWindow();
    const workspace = await waitForWorkspaceByPath(window, workspacePath);
    await openMcpSettings(window);
    const surface = window.getByTestId("settings-surface");
    await expect(surface.getByRole("button", { name: "Check again", exact: true })).toBeEnabled();
    const globalRow = surface.locator('[data-testid="mcp-server-row"]', {
      hasText: "nocmdglobal",
    });
    const projectRow = surface.locator('[data-testid="mcp-server-row"]', {
      hasText: "nocmdproject",
    });

    await harness.electronApp.evaluate(
      ({ BrowserWindow }, { channel, id }) => {
        BrowserWindow.getAllWindows()[0]?.webContents.send(channel, {
          workspaceId: id,
          checking: false,
          signIns: [{ name: "shadowed", phase: "starting" }],
        });
      },
      { channel: desktopIpc.mcpStatusChanged, id: workspace.id },
    );
    const cancelGlobal = globalRow.getByRole("button", { name: "Cancel", exact: true });
    await expect(cancelGlobal).toBeEnabled();
    await expect(projectRow.getByRole("button", { name: "Cancel", exact: true })).toBeEnabled();
    await slowMainIpc(harness, {
      channels: [desktopIpc.cancelMcpSignIn],
      hold: true,
      failWith: "forced cancel failure",
    });
    await cancelGlobal.click();
    await waitForMainIpcCalls(harness, desktopIpc.cancelMcpSignIn, 1);
    // One read right after the row's own render: no retry can hide a stale origin.
    await expect(cancelGlobal).toBeDisabled();
    expect(await globalRow.getAttribute("aria-busy")).toBe("true");
    expect(await projectRow.getAttribute("aria-busy")).toBeNull();

    await releaseMainIpc(harness, desktopIpc.cancelMcpSignIn);
    await waitForMainIpcReplies(harness, desktopIpc.cancelMcpSignIn, 1);
    await expect(cancelGlobal).toBeEnabled();
    expect(await alertUnder(globalRow).isVisible()).toBe(true);
    await expect(alertUnder(globalRow)).toContainText("forced cancel failure");
    await expect(alertUnder(projectRow)).toHaveCount(0);

    await window.getByRole("button", { name: "General", exact: true }).click();
    await expect(window.locator(".view-header__title")).toHaveText("General");
    await window.getByRole("button", { name: "MCP servers", exact: true }).click();
    await expect(window.locator(".view-header__title")).toHaveText("MCP servers");
    await expect(globalRow).toBeVisible();

    const alert = alertUnder(globalRow);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("forced cancel failure");
    await expect(alertUnder(projectRow)).toHaveCount(0);
    await alert.getByRole("button", { name: "Dismiss" }).click();
    await expect(alertUnder(globalRow)).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
