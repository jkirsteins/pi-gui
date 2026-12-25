import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  desktopShortcut,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  startThreadFromSurface,
  stubNextOpenDialog,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import {
  allowAwaitingPhone,
  createRemotePairing,
  newTestPhoneIdentity,
  startInteractivePhone,
  startLocalRelay,
  stopStartedRelays,
  turnOnPhoneAccess,
  writeUiState,
} from "../helpers/remote-bridge";
import { answerCard } from "../helpers/question-cards";
import { startOAuthMcpServer } from "../helpers/oauth-mcp-server";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import { BOOTSTRAP_HEADING } from "../../electron/extensions/project-bootstrap-prompt";
import { firstUser, isTitleRequest, startStopWorkRig } from "../helpers/stop-work-rig";

const execFileAsync = promisify(execFile);

function createButton(window: Page) {
  return window.getByRole("button", { name: "Create project" });
}

function sidebarRow(window: Page) {
  return window.locator(".sidebar__new-project");
}

async function launchWithProject(name = "existing") {
  const path = await makeWorkspace(name);
  const harness = await launchDesktop(await makeUserDataDir(), {
    initialWorkspaces: [path],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, path);
  return { harness, window, path, root: dirname(path) };
}

async function expectForm(window: Page) {
  await expect(createButton(window)).toBeVisible();
  await expect(window.getByLabel("Name", { exact: true })).toBeVisible();
}

test("the sidebar row is quieter than new thread and opens the form", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWithProject();
  try {
    const newThread = window.locator(".sidebar__new");
    await expect(newThread).toBeVisible();
    const row = sidebarRow(window);
    await expect(row).toHaveText("New project");
    const nextToNewThread = await newThread.evaluate(
      (element) => element.nextElementSibling?.classList.contains("sidebar__new-project") ?? false,
    );
    expect(nextToNewThread).toBe(true);

    const styles = await window.evaluate(() => {
      const read = (selector: string) => {
        const style = getComputedStyle(document.querySelector(selector)!);
        return {
          background: style.backgroundColor,
          borders: [
            style.borderTopWidth,
            style.borderRightWidth,
            style.borderBottomWidth,
            style.borderLeftWidth,
          ],
          fontSize: Number.parseFloat(style.fontSize),
        };
      };
      return { row: read(".sidebar__new-project"), newThread: read(".sidebar__new") };
    });
    expect(styles.row.background).toBe("rgba(0, 0, 0, 0)");
    expect(styles.row.borders).toEqual(["0px", "0px", "0px", "0px"]);
    expect(styles.row.fontSize).toBeLessThan(styles.newThread.fontSize);

    await row.click();
    await expectForm(window);
  } finally {
    await harness.close();
  }
});

test("the project picker and the command palette open the form", async () => {
  test.setTimeout(120_000);
  const { harness, window } = await launchWithProject();
  try {
    await openNewThread(window);
    await window.getByTestId("new-thread-project-picker").click();
    const menu = window.getByRole("menu", { name: "Project" });
    const items = menu.getByRole("menuitem");
    const texts = (await items.allTextContents()).map((text) => text.trim());
    expect(texts.slice(-2)).toEqual(["Add folder...", "New project..."]);
    await items.last().click();
    await expectForm(window);

    await openNewThread(window);
    await expect(createButton(window)).toHaveCount(0);

    await window.keyboard.press(desktopShortcut("K"));
    await expect(window.getByTestId("command-palette")).toBeVisible();
    await window.keyboard.type("New project");
    await window.keyboard.press("Enter");
    await expectForm(window);
  } finally {
    await harness.close();
  }
});

test("with no project the sidebar row still opens the form", async () => {
  test.setTimeout(120_000);
  const harness = await launchDesktop(await makeUserDataDir(), { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    const row = sidebarRow(window);
    await expect(row).toBeEnabled();
    await row.click();
    await expect(window.getByLabel("Location")).toHaveValue(join(os.homedir(), "Projects"));
  } finally {
    await harness.close();
  }
});

test("the form shows its fields and the live target path", async () => {
  test.setTimeout(120_000);
  const { harness, window, root } = await launchWithProject();
  try {
    await sidebarRow(window).click();
    await expect(window.getByLabel("Location")).toHaveValue(root);
    await expect(createButton(window)).toBeDisabled();
    await window.getByLabel("Name", { exact: true }).fill("my-app");
    await expect(window.getByTestId("new-project-target")).toHaveText(
      `Creates ${join(root, "my-app")}`,
    );
    await expect(window.getByLabel("What do you want to build?")).toBeVisible();
  } finally {
    await harness.close();
  }
});

test("a non-empty folder is refused and an empty one is accepted", async () => {
  test.setTimeout(120_000);
  const { harness, window, root } = await launchWithProject();
  try {
    const taken = join(root, "taken");
    await mkdir(taken);
    await writeFile(join(taken, "keep.txt"), "keep me");
    await sidebarRow(window).click();
    const name = window.getByLabel("Name", { exact: true });
    await name.fill("taken");
    await expect(window.getByRole("alert")).toHaveText(`${taken} already exists and is not empty.`);
    await expect(createButton(window)).toBeDisabled();
    expect(await readdir(taken)).toEqual(["keep.txt"]);
    expect(await readFile(join(taken, "keep.txt"), "utf8")).toBe("keep me");
    expect((await getDesktopState(window)).workspaces.length).toBe(1);

    await rm(join(taken, "keep.txt"));
    await name.fill("");
    await name.fill("taken");
    await expect(window.getByRole("alert")).toHaveCount(0);
    await expect(createButton(window)).toBeEnabled();
  } finally {
    await harness.close();
  }
});

async function answerSetupCard(window: Page) {
  const question = window.locator("[data-question-card]");
  if (await question.isVisible().catch(() => false)) {
    await answerCard(window, "Continue without the lifecycle");
  }
}

test("create starts a local thread in a new git repo", async () => {
  test.setTimeout(120_000);
  const workspace = await makeWorkspace("existing");
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Bootstrap reply" }),
  });
  try {
    const { window } = rig;
    const root = dirname(workspace);
    await waitForWorkspaceByPath(window, workspace);
    await sidebarRow(window).click();
    await window.getByLabel("Name", { exact: true }).fill("fresh-app");
    await window.getByLabel("What do you want to build?").fill("A reading list app");
    await createButton(window).click();

    const target = join(root, "fresh-app");
    const reply = window.getByText("Bootstrap reply");
    const question = window.locator("[data-question-card]");
    await expect(reply.or(question).first()).toBeVisible({ timeout: 30_000 });
    await answerSetupCard(window);
    await expect(reply).toBeVisible({ timeout: 30_000 });

    expect((await stat(join(target, ".git"))).isDirectory()).toBe(true);
    await expect(
      execFileAsync("git", ["rev-parse", "--verify", "HEAD"], { cwd: target }),
    ).rejects.toThrow();
    await expect(window.locator(".sidebar")).toContainText("fresh-app");
    const state = await getDesktopState(window);
    const selected = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId);
    expect(selected?.path).toBe(await realpath(target));
    expect(state.activeView).toBe("threads");
    expect(state.workspaces.some((entry) => entry.kind === "worktree")).toBe(false);
    const requests = rig.server.requests.filter((request) => !isTitleRequest(request));
    expect(firstUser(requests[0]!)).toBe("A reading list app");
  } finally {
    await rig.close();
  }
});

test("the last used base folder is remembered after a restart", async () => {
  test.setTimeout(120_000);
  const workspace = await makeWorkspace("existing");
  const userDataDir = await makeUserDataDir();
  const folderB = await realpath(await mkdtemp(join(os.tmpdir(), "pi-gui-base-")));
  const options = {
    workspacePath: workspace,
    reply: () => ({ text: "Bootstrap reply" }),
    userDataDir,
  };
  const first = await startStopWorkRig(options);
  try {
    const { window } = first;
    await waitForWorkspaceByPath(window, workspace);
    await sidebarRow(window).click();
    await stubNextOpenDialog(first.harness, [folderB]);
    await window.getByRole("button", { name: "Change..." }).click();
    await expect(window.getByLabel("Location")).toHaveValue(folderB);
    await window.getByLabel("Name", { exact: true }).fill("remembered-app");
    await window.getByLabel("What do you want to build?").fill("Something");
    await createButton(window).click();
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)?.path;
      })
      .toBe(join(folderB, "remembered-app"));
    await expect(
      window.getByText("Bootstrap reply").or(window.locator("[data-question-card]")).first(),
    ).toBeVisible({ timeout: 30_000 });
    await answerSetupCard(window);
    await expect(window.getByText("Bootstrap reply")).toBeVisible({ timeout: 30_000 });
  } finally {
    await first.close();
  }

  const second = await startStopWorkRig(options);
  try {
    await sidebarRow(second.window).click();
    await expect(second.window.getByLabel("Location")).toHaveValue(folderB);
  } finally {
    await second.close();
  }
});

const systemPrompt = (request: ScriptedChatRequest) =>
  request.messages.find((message) => message.role === "system")?.content ?? "";

function requestWithUser(
  rig: { server: { requests: readonly ScriptedChatRequest[] } },
  text: string,
) {
  return rig.server.requests.find(
    (request) =>
      !isTitleRequest(request) &&
      request.messages.some((message) => message.role === "user" && message.content.includes(text)),
  );
}

async function createFreshProject(
  window: Page,
  workspace: string,
  name: string,
  description: string,
) {
  await waitForWorkspaceByPath(window, workspace);
  await sidebarRow(window).click();
  await window.getByLabel("Name", { exact: true }).fill(name);
  await window.getByLabel("What do you want to build?").fill(description);
  await createButton(window).click();
  const reply = window.getByText("Bootstrap reply");
  await expect(reply.or(window.locator("[data-question-card]")).first()).toBeVisible({
    timeout: 30_000,
  });
  await answerSetupCard(window);
  await expect(reply).toBeVisible({ timeout: 30_000 });
}

test("only the new project thread gets the bootstrap instructions, also after a restart", async () => {
  test.setTimeout(180_000);
  const workspace = await makeWorkspace("existing");
  const userDataDir = await makeUserDataDir();
  const options = {
    workspacePath: workspace,
    reply: () => ({ text: "Bootstrap reply" }),
    userDataDir,
  };
  const first = await startStopWorkRig(options);
  try {
    const { window } = first;
    await createFreshProject(window, workspace, "boot-app", "A bootstrap description");
    const request = requestWithUser(first, "A bootstrap description");
    expect(systemPrompt(request!)).toContain(BOOTSTRAP_HEADING);
    await expect(window.getByTestId("transcript")).not.toContainText(BOOTSTRAP_HEADING);
  } finally {
    await first.close();
  }

  const second = await startStopWorkRig(options);
  try {
    const { window } = second;
    await waitForWorkspaceByPath(window, join(dirname(workspace), "boot-app"));
    await window.locator(".sidebar").getByText("boot-app").first().click();
    const composer = window.getByTestId("composer");
    await composer.fill("second bootstrap message");
    await composer.press("Enter");
    await expect.poll(() => requestWithUser(second, "second bootstrap message")).toBeTruthy();
    expect(systemPrompt(requestWithUser(second, "second bootstrap message")!)).toContain(
      BOOTSTRAP_HEADING,
    );

    await startThreadFromSurface(window, {
      environment: "local",
      prompt: "ordinary thread message",
      workspaceName: "boot-app",
    });
    await expect.poll(() => requestWithUser(second, "ordinary thread message")).toBeTruthy();
    expect(systemPrompt(requestWithUser(second, "ordinary thread message")!)).not.toContain(
      BOOTSTRAP_HEADING,
    );
  } finally {
    await second.close();
  }
});

test("a bootstrap thread sees a user-added and a bundled mcp server", async () => {
  test.setTimeout(120_000);
  const workspace = await makeWorkspace("existing");
  const userEcho = await startOAuthMcpServer({ requireSignIn: false });
  const bundledEcho = await startOAuthMcpServer({ requireSignIn: false });
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    reply: () => ({ text: "Bootstrap reply" }),
    seed: async (agentDir) => {
      await writeFile(
        join(agentDir, "mcp.json"),
        JSON.stringify({ mcpServers: { user_echo: { url: userEcho.url, exposure: "deferred" } } }),
      );
    },
    envOverrides: {
      PI_APP_TEST_BUNDLED_MCP_SERVERS: JSON.stringify({
        bundled_echo: { url: bundledEcho.url, exposure: "deferred" },
      }),
    },
  });
  try {
    await createFreshProject(rig.window, workspace, "mcp-app", "An mcp description");
    const prompt = systemPrompt(requestWithUser(rig, "An mcp description")!);
    expect(prompt).toContain("user_echo");
    expect(prompt).toContain("bundled_echo");
  } finally {
    await rig.close();
  }
});

test.afterEach(stopStartedRelays);

test("with an unreadable catalog Create shows the cause, leaves no folder and recovers without a restart", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const base = await realpath(await mkdtemp(join(os.tmpdir(), "pi-gui-new-project-")));
  const catalogPath = join(userDataDir, "catalogs.json");
  const catalog = JSON.stringify({
    version: 2,
    workspaces: [{ workspaceId: base, path: base }],
    sessions: [],
    worktrees: [],
    sessionFiles: {},
  });
  await writeFile(catalogPath, catalog);
  await writeUiState(userDataDir, { version: 19, newProjectBaseFolder: base });
  const harness = await launchDesktop(userDataDir, { testMode: "background" });
  try {
    const window = await harness.firstWindow();
    expect((await getDesktopState(window)).workspaces).toEqual([]);
    await sidebarRow(window).click();
    await window.getByLabel("Name", { exact: true }).fill("my-app");
    await window.getByLabel("What do you want to build?").fill("An app");
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await createButton(window).click();
      await expect(window.locator(".new-project__error")).toContainText(
        "Invalid catalog file contents",
      );
      await expect(createButton(window)).toBeEnabled();
      expect(await readdir(base)).toEqual([]);
    }
    expect(await readFile(catalogPath, "utf8")).toBe(catalog);

    // Once the catalog reads again, the next Create also brings back the saved projects.
    const saved = await realpath(await makeWorkspace("saved-project"));
    const entry = {
      workspaceId: saved,
      path: saved,
      displayName: "saved-project",
      lastOpenedAt: "2026-01-01T00:00:00.000Z",
      sortOrder: 0,
    };
    await writeFile(catalogPath, JSON.stringify({ ...JSON.parse(catalog), workspaces: [entry] }));
    await createButton(window).click();
    await waitForWorkspaceByPath(window, join(base, "my-app"));
    await waitForWorkspaceByPath(window, saved);
  } finally {
    await harness.close();
  }
});

test("a paired phone sees the new project", async () => {
  test.skip(process.platform !== "darwin", "Phone access runs on macOS only");
  test.setTimeout(180_000);
  const relay = await startLocalRelay();
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("existing");
  await writeUiState(userDataDir, { version: 19, remoteRelayUrl: relay.url });
  const rig = await startStopWorkRig({
    workspacePath: workspace,
    userDataDir,
    reply: () => ({ text: "Bootstrap reply" }),
  });
  let phone: Awaited<ReturnType<typeof startInteractivePhone>> | undefined;
  try {
    const { window, harness } = rig;
    await waitForWorkspaceByPath(window, workspace);
    await turnOnPhoneAccess(window);
    const payload = await createRemotePairing(harness);
    phone = await startInteractivePhone({
      payload,
      identity: newTestPhoneIdentity(),
      pair: true,
    });
    await allowAwaitingPhone(window);
    phone.send({ type: "subscribe", content: {} });
    await phone.next((message) => message.type === "state_snapshot");

    await sidebarRow(window).click();
    await window.getByLabel("Name", { exact: true }).fill("phone-app");
    await window.getByLabel("What do you want to build?").fill("A phone visible app");
    await createButton(window).click();

    const listsProject = (message: Message) =>
      (message.type === "state_snapshot" || message.type === "state_change") &&
      (message.content.projects ?? []).some((project) => project.name === "phone-app");
    await phone.next(listsProject, 60_000);
  } finally {
    await phone?.close();
    await rig.close();
  }
});
