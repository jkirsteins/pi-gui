import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  desktopShortcut,
  launchDesktop,
  createNamedThread,
  makeUserDataDir,
  openNewThread,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

async function commit(cwd: string, file: string) {
  await writeFile(join(cwd, file), `${file}\n`);
  git(cwd, "add", file);
  git(cwd, "commit", "-q", "-m", file);
}

/** A bare origin on `jk`, a seed clone, and a project on `main` whose local `jk` tracks `origin/jk`. */
async function makeRepo() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "base-sync-e2e-")));
  const origin = join(root, "origin.git");
  git(root, "init", "-q", "--bare", "-b", "jk", origin);
  const seed = join(root, "seed");
  git(root, "clone", "-q", origin, "seed");
  git(seed, "checkout", "-q", "-b", "main");
  await commit(seed, "main.txt");
  git(seed, "push", "-q", "origin", "main");
  git(seed, "checkout", "-q", "-b", "jk");
  await commit(seed, "jk.txt");
  git(seed, "push", "-q", "origin", "jk");
  const project = join(root, "project");
  git(root, "clone", "-q", "-b", "main", origin, "project");
  git(project, "branch", "--track", "jk", "origin/jk");
  await mkdir(join(project, "openspec"));
  await writeFile(join(project, "openspec", "lifecycle.json"), '{"base":"jk"}');
  const commitOnJk = async (file: string) => {
    git(project, "checkout", "-q", "jk");
    await commit(project, file);
    git(project, "checkout", "-q", "main");
  };
  const pushFromSeed = async (file: string) => {
    await commit(seed, file);
    git(seed, "push", "-q", "origin", "jk");
  };
  return { root, origin, project, commitOnJk, pushFromSeed };
}

async function launch(project: string, extraEnv: Record<string, string> = {}) {
  const userDataDir = await makeUserDataDir();
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [project],
    testMode: "background",
    envOverrides: extraEnv,
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, project);
  return { harness, window };
}

async function turnOnChipInSettings(window: Page) {
  await window.keyboard.press(desktopShortcut(","));
  const surface = window.getByTestId("settings-surface");
  await expect(surface).toBeVisible();
  await surface
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Experimental features" })
    .click();
  const toggle = surface.getByRole("switch", { name: "Show base branch sync status" });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await window.keyboard.press("Escape");
  await expect(surface).toBeHidden();
}

test("with the switch off there is no chip and no sync git command", async () => {
  test.setTimeout(120_000);
  const { project } = await makeRepo();
  const shimDir = await mkdtemp(join(tmpdir(), "base-sync-shim-"));
  const gitLog = join(shimDir, "git.log");
  const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  await writeFile(gitLog, "");
  await writeFile(
    join(shimDir, "git"),
    `#!/bin/sh\necho "$*" >> "$BASE_SYNC_GIT_LOG"\nexec "${realGit}" "$@"\n`,
  );
  await chmod(join(shimDir, "git"), 0o755);
  const { harness, window } = await launch(project, {
    PATH: `${shimDir}${delimiter}${process.env.PATH ?? ""}`,
    BASE_SYNC_GIT_LOG: gitLog,
  });
  const lines = async () => (await readFile(gitLog, "utf8")).split("\n").filter(Boolean);
  try {
    await openNewThread(window);
    await expect(window.getByTestId("topbar").getByTestId("base-sync-chip")).toHaveCount(0);
    expect(
      (await lines()).filter((line) => line.includes("--left-right") || line.startsWith("fetch")),
    ).toEqual([]);

    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    const nav = surface.getByRole("navigation", { name: "Settings sections" });
    await surface.getByLabel("Search settings").fill("sync");
    await expect(nav.getByRole("button")).toHaveText(["Experimental features"]);
    await nav.getByRole("button", { name: "Experimental features" }).click();
    const toggle = surface.getByRole("switch", { name: "Show base branch sync status" });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await window.keyboard.press("Escape");
    await expect(surface).toBeHidden();

    const chip = window.getByTestId("topbar").getByTestId("base-sync-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAccessibleName("Up to date with origin/jk.");
    await expect(chip.getByTestId("base-sync-check")).toHaveCount(1);
    await expect(chip.getByTestId("base-sync-ahead")).toHaveCount(0);
    await expect(chip.getByTestId("base-sync-behind")).toHaveCount(0);
    expect((await lines()).some((line) => line.includes("--left-right"))).toBe(true);
  } finally {
    await harness.close();
  }
});

test("opening the popover fetches and shows the diverged state", async () => {
  test.setTimeout(120_000);
  const { project, origin, commitOnJk, pushFromSeed } = await makeRepo();
  await commitOnJk("l1.txt");
  await commitOnJk("l2.txt");
  await pushFromSeed("remote.txt");
  const oldRemote = git(project, "rev-parse", "refs/remotes/origin/jk");
  const { harness, window } = await launch(project);
  try {
    await turnOnChipInSettings(window);
    const chip = window.getByTestId("base-sync-chip");
    await expect(chip).toHaveAccessibleName("jk has 2 commits not pushed to origin/jk.");
    await expect(chip.getByTestId("base-sync-ahead")).toHaveText("2");
    await expect(chip.getByTestId("base-sync-behind")).toHaveCount(0);
    await expect(chip.getByTestId("base-sync-check")).toHaveCount(0);
    expect(git(project, "rev-parse", "refs/remotes/origin/jk")).toBe(oldRemote);

    await chip.click();
    const diverged =
      "jk and origin/jk have diverged. jk has 2 commits not pushed, and origin/jk has 1 commit not in your local jk.";
    await expect(chip.getByTestId("base-sync-behind")).toHaveText("1");
    await expect(chip.getByTestId("base-sync-ahead")).toHaveText("2");
    const dialog = window.getByRole("dialog", { name: "Base branch sync" });
    await expect(dialog).toBeVisible();
    expect(git(project, "rev-parse", "refs/remotes/origin/jk")).toBe(
      git(project, "--git-dir", origin, "rev-parse", "jk"),
    );
    await expect(chip).toHaveAccessibleName(diverged);
    await expect(dialog.getByTestId("base-sync-sentence")).toHaveText(diverged);
    await expect(dialog.getByTestId("base-sync-fetched")).toHaveText(/^Last fetched at /);
  } finally {
    await harness.close();
  }
});

test("a failed refresh shows git's message and keeps the counts", async () => {
  test.setTimeout(120_000);
  const { project, root, commitOnJk } = await makeRepo();
  await commitOnJk("l1.txt");
  const { harness, window } = await launch(project);
  try {
    await turnOnChipInSettings(window);
    const chip = window.getByTestId("base-sync-chip");
    await expect(chip).toHaveAccessibleName("jk has 1 commit not pushed to origin/jk.");
    await chip.click();
    const dialog = window.getByRole("dialog", { name: "Base branch sync" });
    const fetched = dialog.getByTestId("base-sync-fetched");
    await expect(fetched).toHaveText(/^Last fetched at /);
    const before = await fetched.textContent();

    git(project, "remote", "set-url", "origin", join(root, "does-not-exist.git"));
    await dialog.getByRole("button", { name: "Refresh" }).click();
    const error = dialog.getByTestId("base-sync-error");
    await expect(error).toHaveText(/^Fetch failed: /);
    await expect(error).toContainText("does not appear to be a git repository");
    await expect(chip).toHaveAccessibleName("jk has 1 commit not pushed to origin/jk.");
    await expect(fetched).toHaveText(before ?? "");
  } finally {
    await harness.close();
  }
});

test("reopening the popover during a fetch starts no second fetch", async () => {
  test.setTimeout(120_000);
  const { root, project } = await makeRepo();
  const shimDir = await mkdtemp(join(tmpdir(), "base-sync-hold-"));
  const realGit = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  await writeFile(
    join(shimDir, "git"),
    `#!/bin/sh\nif [ "$1" = fetch ]; then echo fetch >> "$BASE_SYNC_ROOT/fetch.log"; while [ ! -f "$BASE_SYNC_ROOT/release" ]; do sleep 0.05; done; fi\nexec "${realGit}" "$@"\n`,
  );
  await chmod(join(shimDir, "git"), 0o755);
  const fetches = async () =>
    (await readFile(join(root, "fetch.log"), "utf8").catch(() => "")).split("\n").filter(Boolean)
      .length;
  const { harness, window } = await launch(project, {
    PATH: `${shimDir}${delimiter}${process.env.PATH ?? ""}`,
    BASE_SYNC_ROOT: root,
  });
  try {
    await turnOnChipInSettings(window);
    const chip = window.getByTestId("base-sync-chip");
    await chip.click();
    const dialog = window.getByRole("dialog", { name: "Base branch sync" });
    const fetched = dialog.getByTestId("base-sync-fetched");
    const refresh = dialog.getByRole("button", { name: "Refresh" });
    await expect.poll(fetches).toBe(1);
    await expect(fetched).toHaveText("Fetching...");
    await expect(refresh).toBeDisabled();

    await window.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await chip.click();
    await expect(fetched).toHaveText("Fetching...");
    await expect(refresh).toBeDisabled();
    expect(await fetches()).toBe(1);

    await window.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await window.keyboard.press(desktopShortcut(","));
    const surface = window.getByTestId("settings-surface");
    await expect(surface).toBeVisible();
    await surface
      .getByRole("navigation", { name: "Settings sections" })
      .getByRole("button", { name: "Experimental features", exact: true })
      .click();
    const toggle = surface.getByRole("switch", { name: "Show base branch sync status" });
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await window.keyboard.press("Escape");
    await expect(surface).toBeHidden();
    await expect(chip).toHaveCount(0);
    await turnOnChipInSettings(window);
    await chip.click();
    await expect(fetched).toHaveText("Fetching...");
    await expect(refresh).toBeDisabled();

    await writeFile(join(root, "release"), "");
    await expect(fetched).toHaveText(/^Last fetched at /);
    await expect(refresh).toBeEnabled();
    expect(await fetches()).toBe(1);
  } finally {
    await writeFile(join(root, "release"), "");
    await harness.close();
  }
});

test("the popover fits a narrow window", async () => {
  test.setTimeout(120_000);
  const { project, commitOnJk, pushFromSeed } = await makeRepo();
  await commitOnJk("l1.txt");
  await pushFromSeed("remote.txt");
  const { harness, window } = await launch(project);
  try {
    await createNamedThread(
      window,
      "A thread title that is long enough to push the topbar chip far over to the right side of the window",
    );
    await harness.electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.setSize(560, 700),
    );
    await expect.poll(() => window.evaluate(() => globalThis.window.innerWidth)).toBe(560);
    const backdrop = window.getByTestId("sidebar-drawer-backdrop");
    if (await backdrop.isVisible()) {
      await backdrop.click();
      await expect(backdrop).toBeHidden();
    }
    await turnOnChipInSettings(window);
    await window.getByTestId("base-sync-chip").click();
    const dialog = window.getByRole("dialog", { name: "Base branch sync" });
    await expect(dialog.getByTestId("base-sync-fetched")).toHaveText(/^Last fetched at /);
    const box = await dialog.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const main = element.closest(".main")!.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        mainLeft: main.left,
        mainRight: main.right,
        innerWidth: globalThis.window.innerWidth,
      };
    });
    expect(box.left).toBeGreaterThanOrEqual(box.mainLeft);
    expect(box.right).toBeLessThanOrEqual(box.mainRight);
    expect(box.right).toBeLessThanOrEqual(box.innerWidth);
  } finally {
    await harness.close();
  }
});
