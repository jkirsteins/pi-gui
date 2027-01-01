import { execFile } from "node:child_process";
import { mkdir, realpath, rm, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import {
  acceptNextDialog,
  addWorkspaceViaIpc,
  assertExists,
  chooseThreadGrouping,
  createNamedThread,
  createWorktreeThread,
  createSessionViaIpc,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeWorkspace,
  makeUserDataDir,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const execFileAsync = promisify(execFile);

async function git(repoPath: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", ["-C", repoPath, ...args]);
  return stdout.trim();
}

async function addLinkedWorktree(
  repoPath: string,
  worktreePath: string,
  branchName: string,
): Promise<void> {
  await mkdir(dirname(worktreePath), { recursive: true });
  await git(repoPath, "worktree", "add", "-b", branchName, worktreePath, "HEAD");
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function isPathWithin(root: string, candidate: string): boolean {
  const relativePath = relative(root, candidate);
  return (
    relativePath !== "" &&
    relativePath !== ".." &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath)
  );
}

test("scopes worktree creation and startup collection to the active profile", async () => {
  test.setTimeout(180_000);
  const profileA = await makeUserDataDir("pi-gui-profile-a-");
  const profileB = await makeUserDataDir("pi-gui-profile-b-");
  const fakeHome = await makeUserDataDir("pi-gui-fake-home-");
  const workspacePath = await makeGitWorkspace("worktree-profile-isolation");
  const profileARoot = join(profileA, "worktrees");
  const profileBOrphan = join(profileB, "worktrees", "repo", "profile-b-orphan");
  const legacyWorktree = join(fakeHome, ".pi", "worktrees", "repo", "legacy");
  let profileAWorktree: string | undefined;

  try {
    await addLinkedWorktree(workspacePath, legacyWorktree, "pi/legacy");
    const canonicalLegacyWorktree = await realpath(legacyWorktree);
    const profileAHarness = await launchDesktop(profileA, {
      initialWorkspaces: [workspacePath],
      testMode: "background",
      envOverrides: { HOME: fakeHome },
    });
    try {
      const window = await profileAHarness.firstWindow();
      const rootWorkspace = await waitForWorkspaceByPath(window, workspacePath);
      await addWorkspaceViaIpc(window, legacyWorktree);
      const legacyWorkspace = await waitForWorkspaceByPath(window, canonicalLegacyWorktree);
      expect(legacyWorkspace.kind).toBe("worktree");

      profileAWorktree = (await createWorktreeThread(window, rootWorkspace)).path;
      assertExists(profileAWorktree, "Expected profile A to create a worktree");
      expect(isPathWithin(await realpath(profileARoot), profileAWorktree)).toBe(true);
      expect(await pathExists(profileAWorktree)).toBe(true);
    } finally {
      await profileAHarness.close();
    }

    assertExists(profileAWorktree, "Expected profile A worktree path");
    await addLinkedWorktree(workspacePath, profileBOrphan, "pi/profile-b-orphan");

    const profileBHarness = await launchDesktop(profileB, {
      initialWorkspaces: [],
      testMode: "background",
      envOverrides: { HOME: fakeHome },
    });
    try {
      await profileBHarness.firstWindow();
      await expect.poll(() => pathExists(profileBOrphan)).toBe(false);
      expect(await pathExists(profileAWorktree)).toBe(true);
      expect(await pathExists(legacyWorktree)).toBe(true);
    } finally {
      await profileBHarness.close();
    }

    const profileACompatibilityHarness = await launchDesktop(profileA, {
      initialWorkspaces: [],
      testMode: "background",
      envOverrides: { HOME: fakeHome },
    });
    try {
      const window = await profileACompatibilityHarness.firstWindow();
      const rememberedProfileAWorktree = await waitForWorkspaceByPath(window, profileAWorktree);
      const legacyWorkspace = await waitForWorkspaceByPath(window, canonicalLegacyWorktree);
      expect(rememberedProfileAWorktree.kind).toBe("worktree");
      expect(await pathExists(rememberedProfileAWorktree.path)).toBe(true);
      expect(legacyWorkspace.kind).toBe("worktree");
      await window.evaluate(async (workspaceId) => {
        await globalThis.window.piApp.selectWorkspace(workspaceId);
      }, legacyWorkspace.id);
      const state = await getDesktopState(window);
      expect(state.selectedWorkspaceId).toBe(legacyWorkspace.id);
      expect(await pathExists(canonicalLegacyWorktree)).toBe(true);
    } finally {
      await profileACompatibilityHarness.close();
    }

    await rm(join(profileA, "catalogs.json"), { force: true });
    const profileAReconcileHarness = await launchDesktop(profileA, {
      initialWorkspaces: [],
      testMode: "background",
      envOverrides: { HOME: fakeHome },
    });
    try {
      await profileAReconcileHarness.firstWindow();
      await expect.poll(() => pathExists(profileAWorktree)).toBe(false);
      expect(await pathExists(legacyWorktree)).toBe(true);
    } finally {
      await profileAReconcileHarness.close();
    }
  } finally {
    for (const worktreePath of [profileAWorktree, profileBOrphan, legacyWorktree]) {
      if (worktreePath) {
        await git(workspacePath, "worktree", "remove", "--force", worktreePath).catch(
          () => undefined,
        );
      }
    }
    await rm(profileA, { recursive: true, force: true });
    await rm(profileB, { recursive: true, force: true });
    await rm(fakeHome, { recursive: true, force: true });
    await rm(dirname(workspacePath), { recursive: true, force: true });
  }
});

test("shows a worktree icon in the sidebar without a local text badge", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeGitWorkspace("worktree-sidebar-indicator");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const rootWorkspace = await waitForWorkspaceByPath(window, workspacePath);

    await createNamedThread(window, "Local thread");
    const localRow = window.locator(".session-row", { hasText: "Local thread" });
    await expect(localRow).toBeVisible();
    await expect(localRow).toHaveAttribute("data-sidebar-indicator", "none");
    await expect(localRow.locator(".session-row__workspace-icon")).toHaveCount(0);
    await chooseThreadGrouping(window, "workspace");

    const firstWorktree = await createWorktreeThread(window, rootWorkspace);

    await createSessionViaIpc(window, firstWorktree.id, "Worktree thread");
    const worktreeRow = window.locator(".session-row", { hasText: "Worktree thread" });
    await expect(worktreeRow).toBeVisible();
    await expect(worktreeRow).toHaveAttribute("data-sidebar-indicator", "none");
    await expect(worktreeRow.locator(".session-row__workspace-icon")).toHaveCount(1);
    await expect(window.getByTestId("workspace-list")).not.toContainText("Local project");
  } finally {
    await harness.close();
  }
});

test("row actions clear the worktree icon", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeGitWorkspace("worktree-row-actions");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const rootWorkspace = await waitForWorkspaceByPath(window, workspacePath);
    await chooseThreadGrouping(window, "workspace");
    const worktree = await createWorktreeThread(window, rootWorkspace);
    await createSessionViaIpc(window, worktree.id, "Worktree thread");

    const worktreeRow = window.locator(".session-row", { hasText: "Worktree thread" });
    const measure = () =>
      worktreeRow.evaluate((rowElement) => {
        const icon = rowElement.querySelector(".session-row__workspace-icon");
        if (!icon) throw new Error("Row has no worktree icon");
        const rowBox = rowElement.getBoundingClientRect();
        const visible = [...rowElement.querySelectorAll(".session-row__action")]
          .map((button) => ({
            box: button.getBoundingClientRect(),
            style: getComputedStyle(button),
          }))
          .filter(({ box, style }) => box.width > 0 && style.visibility !== "hidden");
        return {
          iconRight: icon.getBoundingClientRect().right,
          rowRight: rowBox.right,
          lefts: visible.map(({ box }) => box.left),
          rights: visible.map(({ box }) => box.right),
        };
      });
    const expectClear = (measured: Awaited<ReturnType<typeof measure>>, label: string): void => {
      expect(measured.lefts.length, `${label}: visible actions`).toBeGreaterThan(0);
      expect(
        Math.min(...measured.lefts) - measured.iconRight,
        `${label}: gap`,
      ).toBeGreaterThanOrEqual(2);
      expect(Math.max(...measured.rights), `${label}: inside row`).toBeLessThanOrEqual(
        measured.rowRight + 0.5,
      );
    };

    await worktreeRow.hover();
    await expect(worktreeRow.locator(".session-row__action").first()).toBeVisible();
    expectClear(await measure(), "hovered");

    await worktreeRow.getByRole("button", { name: /^Pin Worktree thread/ }).click();
    await window.mouse.move(2, 2);
    await expect(worktreeRow.getByRole("button", { name: /^Unpin Worktree thread/ })).toBeVisible();
    expectClear(await measure(), "pinned, not hovered");
  } finally {
    await harness.close();
  }
});

test("keeps orphaned worktree workspaces visible after removing the root workspace", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeGitWorkspace("worktree-orphan-visibility");
  const otherPath = await makeWorkspace("worktree-orphan-other");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [otherPath, workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const rootWorkspace = await waitForWorkspaceByPath(window, workspacePath);

    await chooseThreadGrouping(window, "workspace");
    const createdWorkspace = await createWorktreeThread(window, rootWorkspace);

    await window
      .getByRole("button", { name: `Workspace actions for ${rootWorkspace.name}` })
      .click();
    const acceptRemoval = window.waitForEvent("dialog").then((dialog) => dialog.accept());
    await Promise.all([window.getByRole("button", { name: "Remove" }).click(), acceptRemoval]);

    await expect(window.getByTestId("empty-state")).toHaveCount(0);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces.some((workspace) => workspace.id === createdWorkspace.id);
      })
      .toBe(true);

    const otherWorkspace = await waitForWorkspaceByPath(window, otherPath);
    const thread = (await getDesktopState(window)).workspaces.find(
      (workspace) => workspace.id === createdWorkspace.id,
    )?.sessions[0];
    assertExists(thread, "the worktree has no thread");
    const row = window
      .locator(`.workspace-group[data-workspace-id="${createdWorkspace.id}"] .session-row`)
      .filter({ hasText: thread.title });
    await row.locator(".session-row__select").click();
    await expect(window.locator(".chat-header__title")).toHaveText(thread.title);
    await row.hover();
    acceptNextDialog(window);
    await row.getByLabel(`Archive ${thread.title}`).click();

    await expect
      .poll(async () => (await getDesktopState(window)).workspaces.map((entry) => entry.id), {
        timeout: 30_000,
      })
      .toEqual([otherWorkspace.id]);
    await expect(window.getByTestId("new-thread-logo")).toBeVisible();
    await expect(window.getByTestId("new-thread-project-picker")).toContainText(
      otherWorkspace.name,
    );
  } finally {
    await harness.close();
  }
});

async function expectOrphanWorktreeRemoval(workspacePath: string): Promise<void> {
  const userDataDir = await makeUserDataDir();
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const rootWorkspace = await waitForWorkspaceByPath(window, workspacePath);
    await chooseThreadGrouping(window, "workspace");

    const worktree = await createWorktreeThread(window, rootWorkspace);
    expect(await pathExists(worktree.path)).toBe(true);

    window.on("dialog", (dialog) => {
      dialog.accept().catch(() => undefined);
    });
    await window
      .getByRole("button", { name: `Workspace actions for ${rootWorkspace.name}` })
      .click();
    await window.getByRole("button", { name: "Remove", exact: true }).click();
    const worktreeRow = window.locator(
      `.workspace-group[data-workspace-id="${worktree.id}"] .workspace-row`,
    );
    await expect(worktreeRow).toBeVisible();

    await window.getByRole("button", { name: `Workspace actions for ${worktree.name}` }).click();
    await window.getByRole("button", { name: "Remove worktree" }).click();

    await expect(worktreeRow).toHaveCount(0);
    await expect(window.getByRole("alert")).toHaveCount(0);
    // The row leaves at the click; main finishes the removal after that.
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces.some(
            (workspace) => workspace.path === worktree.path,
          ),
        { timeout: 30_000 },
      )
      .toBe(false);
    const state = await getDesktopState(window);
    expect(state.lastError ?? "").toBe("");
    expect(state.workspaces.some((workspace) => workspace.path === worktree.path)).toBe(false);
    expect(state.selectedWorkspaceId).not.toBe(worktree.id);
    expect(state.selectedWorkspaceId).not.toBe(rootWorkspace.id);
    expect(await pathExists(worktree.path)).toBe(false);
    expect(await git(workspacePath, "worktree", "list", "--porcelain")).not.toContain(
      worktree.path,
    );
    expect(await git(workspacePath, "rev-parse", "--git-dir")).toBeTruthy();
  } finally {
    await harness.close();
  }
}

test("removing a worktree under its project keeps its threads under the project, also after a restart", async () => {
  test.setTimeout(180_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeGitWorkspace("worktree-removal-keeps-threads");
  let harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    let window = await harness.firstWindow();
    const rootWorkspace = await waitForWorkspaceByPath(window, workspacePath);
    await chooseThreadGrouping(window, "workspace");
    const worktree = await createWorktreeThread(window, rootWorkspace);
    await createSessionViaIpc(window, worktree.id, "Kept thread");
    const sessionId = (await getDesktopState(window)).workspaces
      .find((workspace) => workspace.id === worktree.id)
      ?.sessions.find((session) => session.title === "Kept thread")?.id;
    assertExists(sessionId, "Expected the thread in the worktree");
    expect(await pathExists(worktree.path)).toBe(true);
    expect(
      await git(workspacePath, "branch", "--list", "pi/*", "--format=%(refname:short)"),
    ).not.toBe("");

    // The sidebar has no Remove worktree action for a worktree whose project is in the app; the orphan row's action makes this same call.
    await window.evaluate((input) => globalThis.window.piApp.removeWorktree(input), {
      workspaceId: rootWorkspace.id,
      worktreeId: worktree.path,
    });

    const expectKept = async () => {
      await expect
        .poll(async () => {
          const state = await getDesktopState(window);
          const kept = state.workspaces.find((workspace) => workspace.path === worktree.path);
          return {
            kind: kept?.kind,
            root: kept?.rootWorkspaceId,
            removed: kept?.worktreeRemoved,
            thread: kept?.sessions.some((session) => session.id === sessionId),
          };
        })
        .toEqual({ kind: "worktree", root: rootWorkspace.id, removed: true, thread: true });
      await expect(
        window.locator(`.workspace-group[data-workspace-id="${worktree.id}"]`),
      ).toHaveCount(0);
    };

    expect(await pathExists(worktree.path)).toBe(false);
    expect(await git(workspacePath, "branch", "--list", "pi/*", "--format=%(refname:short)")).toBe(
      "",
    );
    await expectKept();

    await harness.close();
    harness = await launchDesktop(userDataDir, { testMode: "background" });
    window = await harness.firstWindow();
    await waitForWorkspaceByPath(window, workspacePath);
    await expectKept();
  } finally {
    await harness.close();
  }
});

test("removing a worktree from an orphan worktree row removes it from disk and the app", async () => {
  test.setTimeout(90_000);
  await expectOrphanWorktreeRemoval(await makeGitWorkspace("worktree-orphan-removal"));
});

test("removing an orphan worktree works for a project whose git directory is elsewhere", async () => {
  test.setTimeout(90_000);
  const workspacePath = await makeWorkspace("worktree-orphan-separate-git-dir");
  const gitDir = join(dirname(workspacePath), `${basename(workspacePath)}-metadata.git`);
  await git(workspacePath, "init", "-b", "main", "--separate-git-dir", gitDir);
  await git(workspacePath, "config", "user.name", "Pi App Tests");
  await git(workspacePath, "config", "user.email", "pi-gui-tests@example.com");
  await git(workspacePath, "commit", "--allow-empty", "-m", "init");
  await expectOrphanWorktreeRemoval(workspacePath);
});

test("an orphan worktree removed from a subfolder project nests again when that project is added back", async () => {
  test.setTimeout(120_000);
  const repo = await makeGitWorkspace("orphan-subfolder");
  const project = join(repo, "subfolder");
  await mkdir(project);
  const userDataDir = await makeUserDataDir();
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [project],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const root = await waitForWorkspaceByPath(window, project);
    await chooseThreadGrouping(window, "workspace");
    const worktree = await createWorktreeThread(window, root);
    window.on("dialog", (dialog) => {
      dialog.accept().catch(() => undefined);
    });
    await window.getByRole("button", { name: `Workspace actions for ${root.name}` }).click();
    await window.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(
      window.locator(`.workspace-group[data-workspace-id="${worktree.id}"] .workspace-row`),
    ).toBeVisible();
    await window.getByRole("button", { name: `Workspace actions for ${worktree.name}` }).click();
    await window.getByRole("button", { name: "Remove worktree" }).click();
    await expect.poll(() => pathExists(worktree.path)).toBe(false);

    await addWorkspaceViaIpc(window, project);
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        const readded = state.workspaces.find((workspace) => workspace.path === project);
        const kept = state.workspaces.find((workspace) => workspace.path === worktree.path);
        return {
          root: kept?.rootWorkspaceId === readded?.id && readded !== undefined,
          removed: kept?.worktreeRemoved,
        };
      })
      .toEqual({ root: true, removed: true });
  } finally {
    await harness.close();
  }
});

test("a git worktree the user opens is its own folder and nests the worktrees made from it", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeGitWorkspace("worktree-user-checkout");
  const userCheckout = join(dirname(workspacePath), "my-feature");
  await addLinkedWorktree(workspacePath, userCheckout, "feature/user-checkout");
  const checkoutPath = await realpath(userCheckout);

  let harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath, userCheckout],
    testMode: "background",
  });
  let createdPath: string | undefined;
  try {
    const window = await harness.firstWindow();
    const root = await waitForWorkspaceByPath(window, workspacePath);
    const checkout = await waitForWorkspaceByPath(window, checkoutPath);
    expect(checkout.kind).toBe("primary");
    for (const folder of [root, checkout]) {
      await expect(
        window
          .getByTestId("workspace-list")
          .getByRole("button", { name: folder.name, exact: true }),
      ).toBeVisible();
    }

    // The user's own checkout offers to make a worktree, never to delete itself.
    await window.getByRole("button", { name: `Workspace actions for ${checkout.name}` }).click();
    await expect(window.getByRole("button", { name: "Remove worktree" })).toHaveCount(0);
    await window.keyboard.press("Escape");
    createdPath = (await createWorktreeThread(window, checkout)).path;
    const state = await getDesktopState(window);
    expect(state.worktreesByWorkspace[checkout.id]?.map((worktree) => worktree.path)).toEqual([
      createdPath,
    ]);
    expect(state.worktreesByWorkspace[root.id] ?? []).toEqual([]);
  } finally {
    await harness.close();
  }

  harness = await launchDesktop(userDataDir, { initialWorkspaces: [], testMode: "background" });
  try {
    const window = await harness.firstWindow();
    const root = await waitForWorkspaceByPath(window, workspacePath);
    const checkout = await waitForWorkspaceByPath(window, checkoutPath);
    assertExists(createdPath, "Expected the created worktree path");
    const created = await waitForWorkspaceByPath(window, createdPath);
    expect(root.kind).toBe("primary");
    expect(checkout.kind).toBe("primary");
    expect(created.kind).toBe("worktree");
    expect(created.rootWorkspaceId).toBe(checkout.id);
  } finally {
    await harness.close();
  }
});
