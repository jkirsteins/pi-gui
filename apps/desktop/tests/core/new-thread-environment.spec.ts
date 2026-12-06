import { expect, test, type Page } from "@playwright/test";
import {
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  openNewThread,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const localButton = (window: Page) => window.getByRole("button", { name: "Local", exact: true });
const worktreeButton = (window: Page) =>
  window.getByRole("button", { name: "Worktree", exact: true });

async function expectSelected(window: Page, environment: "local" | "worktree") {
  const active = environment === "local" ? localButton(window) : worktreeButton(window);
  const inactive = environment === "local" ? worktreeButton(window) : localButton(window);
  await expect(active).toHaveClass(/new-thread__environment--active/);
  await expect(inactive).not.toHaveClass(/new-thread__environment--active/);
}

async function startFromPrompt(window: Page, prompt: string) {
  await window.getByLabel("New thread prompt").fill(prompt);
  const startButton = window.getByRole("button", { name: "Start thread" });
  await expect(startButton).toBeEnabled({ timeout: 15_000 });
  await startButton.click();
  await expect(window.getByTestId("composer")).toBeVisible({ timeout: 30_000 });
}

async function sessionOwners(window: Page) {
  const state = await getDesktopState(window);
  return state.workspaces.filter((workspace) => workspace.sessions.length > 0);
}

test("a git folder starts new threads in a worktree by default", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const gitPath = await makeGitWorkspace("env-default-git");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [gitPath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const root = await waitForWorkspaceByPath(window, gitPath);
    await expect
      .poll(async () => (await getDesktopState(window)).workspaces[0]?.isGitRepository)
      .toBe(true);
    await openNewThread(window);
    await expectSelected(window, "worktree");
    await startFromPrompt(window, "Default environment");

    await expect.poll(async () => (await sessionOwners(window)).length).toBe(1);
    const [owner] = await sessionOwners(window);
    expect(owner?.kind).toBe("worktree");
    expect(owner?.rootWorkspaceId).toBe(root.id);
    expect(owner?.path).not.toBe(gitPath);
    const after = (await getDesktopState(window)).workspaces.find((w) => w.id === root.id);
    expect(after?.sessions).toHaveLength(0);
  } finally {
    await harness.close();
  }
});

test("choosing Local in a git folder starts the thread in the folder itself", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const gitPath = await makeGitWorkspace("env-local-git");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [gitPath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const root = await waitForWorkspaceByPath(window, gitPath);
    await openNewThread(window);
    await localButton(window).click();
    await startFromPrompt(window, "Local start");

    await expect.poll(async () => (await sessionOwners(window)).length).toBe(1);
    const [owner] = await sessionOwners(window);
    expect(owner?.id).toBe(root.id);
    const state = await getDesktopState(window);
    expect(state.workspaces).toHaveLength(1);
  } finally {
    await harness.close();
  }
});

test("the new thread surface returns to Worktree after a Local start", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const gitPath = await makeGitWorkspace("env-reset-git");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [gitPath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, gitPath);
    await openNewThread(window);
    await localButton(window).click();
    await expectSelected(window, "local");
    await startFromPrompt(window, "Local then reopen");

    await window
      .locator(".sidebar")
      .getByRole("button", { name: "New thread", exact: true })
      .click();
    await expect(window.getByTestId("new-thread-composer")).toBeVisible({ timeout: 15_000 });
    await expectSelected(window, "worktree");
  } finally {
    await harness.close();
  }
});

test("a non-git folder defaults to Local and cannot pick Worktree", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const plainPath = await makeWorkspace("env-plain");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [plainPath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const plain = await waitForWorkspaceByPath(window, plainPath);
    await openNewThread(window);
    await expectSelected(window, "local");
    await expect(worktreeButton(window)).toBeDisabled();
    await startFromPrompt(window, "Plain folder");

    await expect.poll(async () => (await sessionOwners(window)).length).toBe(1);
    const [owner] = await sessionOwners(window);
    expect(owner?.id).toBe(plain.id);
  } finally {
    await harness.close();
  }
});

test("switching the folder picker between git and non-git folders updates the environment", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const gitPath = await makeGitWorkspace("env-picker-git");
  const git2Path = await makeGitWorkspace("env-picker-git2");
  const plainPath = await makeWorkspace("env-picker-plain");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [gitPath, git2Path, plainPath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const git = await waitForWorkspaceByPath(window, gitPath);
    const git2 = await waitForWorkspaceByPath(window, git2Path);
    const plain = await waitForWorkspaceByPath(window, plainPath);
    await openNewThread(window);
    const pickFolder = async (name: string) => {
      await window.getByTestId("new-thread-project-picker").click();
      await window
        .getByRole("menu", { name: "Project" })
        .getByRole("menuitemradio", { name, exact: true })
        .click();
    };

    await pickFolder(git.name);
    await expectSelected(window, "worktree");
    await expect(worktreeButton(window)).toBeEnabled();

    await pickFolder(plain.name);
    await expectSelected(window, "local");
    await expect(worktreeButton(window)).toBeDisabled();

    await pickFolder(git.name);
    await expectSelected(window, "worktree");
    await expect(worktreeButton(window)).toBeEnabled();

    await localButton(window).click();
    await expectSelected(window, "local");
    await pickFolder(plain.name);
    await pickFolder(git.name);
    await expectSelected(window, "worktree");

    await localButton(window).click();
    await pickFolder(git2.name);
    await expectSelected(window, "worktree");
    await expect(worktreeButton(window)).toBeEnabled();
  } finally {
    await harness.close();
  }
});
