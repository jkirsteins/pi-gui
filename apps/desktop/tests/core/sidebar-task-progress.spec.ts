import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  seedAgentDir,
  seedNamedTextSessionFixture,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";

const run = promisify(execFile);
const MIN = 60_000;
const TASK_DIR = join(".pi-gui", "bundled-plugins", "lifecycle");
const LEAD_TITLE = "[Build] TASK-9: Roll up";
const WORKER_TITLE = "Implementer: TASK-9: Roll up";
const PLAIN_TITLE = "Plain thread";
const OLD_TITLE = "[Review] TASK-8: Old";

const SPEC = `## ADDED Requirements

### Requirement: Roll up

#### Scenario: Alpha scenario

- **WHEN** a
- **THEN** b

#### Scenario: Beta scenario

- **WHEN** a
- **THEN** b
`;

const CHECKS = `## Scenario checks

### x

#### Roll up

- Alpha scenario: \`check-A\`
- Beta scenario: \`check-B\`
`;

async function git(cwd: string, args: string[], secondsAgo = 0) {
  const date = `${Math.floor(Date.now() / 1000) - secondsAgo} +0000`;
  const { stdout } = await run("git", args, {
    cwd,
    env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date },
  });
  return stdout.trim();
}

async function writeIn(root: string, rel: string, text: string) {
  await mkdir(join(root, rel, ".."), { recursive: true });
  await writeFile(join(root, rel), text);
}

type Run = { command: string; exitCode: number; tree: string; at: number };
const writeLedger = (root: string, runs: Run[]) =>
  writeIn(root, join(TASK_DIR, "checks.json"), JSON.stringify({ runs }));
const writeState = (root: string, state: Record<string, unknown>) =>
  writeIn(root, join(TASK_DIR, "state.json"), JSON.stringify(state));

async function launch() {
  const userDataDir = await makeUserDataDir("pi-task-progress-");
  const agentDir = join(userDataDir, "agent");
  const lead = await makeGitWorkspace("rollup-lead");
  const done = await makeGitWorkspace("rollup-done");
  await writeIn(lead, "openspec/changes/roll-up/specs/x/spec.md", SPEC);
  await writeIn(lead, "openspec/changes/roll-up/tasks.md", CHECKS);
  await git(lead, ["add", "-A"], 40 * 60);
  await git(lead, ["commit", "-m", "spec"], 40 * 60);
  const tree = await git(lead, ["rev-parse", "HEAD^{tree}"]);
  const now = Date.now();
  await writeState(lead, {
    stage: "build",
    taskName: "Roll up",
    change: "roll-up",
    stageEnteredAt: now - 125 * MIN,
  });
  await writeLedger(lead, [{ command: "check-A", exitCode: 0, tree, at: now - 12 * MIN }]);
  await writeState(done, { stage: "done", taskName: "Old" });

  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  for (const [workspace, title] of [
    [lead, LEAD_TITLE],
    [lead, WORKER_TITLE],
    [lead, PLAIN_TITLE],
    [done, OLD_TITLE],
  ] as const) {
    await seedNamedTextSessionFixture(agentDir, workspace, {
      title,
      userText: `Synthetic ${title}`,
      assistantText: "Reply",
    });
  }
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [lead, done],
    testMode: "background",
    scrubProviderEnv: true,
  });
  const window = await harness.firstWindow();
  await waitForWorkspaceByPath(window, lead);
  await waitForWorkspaceByPath(window, done);
  for (const button of await window.getByRole("button", { name: /^Show more/ }).all())
    await button.click();
  await expect(window.locator(".session-row")).toHaveCount(4);
  return { harness, window, lead, done, tree };
}

const tickTaskProgress = (harness: DesktopHarness) =>
  harness.electronApp.evaluate(async () => {
    const hooks = (
      globalThis as { __PI_APP_TEST_HOOKS?: { tickTaskProgress?: () => Promise<void> } }
    ).__PI_APP_TEST_HOOKS;
    if (!hooks?.tickTaskProgress) throw new Error("tickTaskProgress hook is unavailable");
    await hooks.tickTaskProgress();
  });

const leadRow = (window: Page) =>
  window.locator(".session-row").filter({ has: window.locator(".session-row__stage--build") });

const warningColor = (window: Page) =>
  window.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--warning)";
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });

const computed = (locator: Locator, property: string) =>
  locator.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);

test("a lead row shows its short progress, and other rows do not", async () => {
  test.setTimeout(180_000);
  const { harness, window, lead, done } = await launch();
  try {
    const row = leadRow(window);
    const progress = row.getByTestId("task-progress");
    await tickTaskProgress(harness);
    await expect(progress).toHaveCount(1);
    const text = progress.locator(".session-row__task-progress-text");
    await expect(text).toHaveText(/^2h 0\dm - 1\/2 pass - commit 4\dm ago - quiet \d+m$/);
    expect(await text.textContent()).not.toContain("Build");
    const title = await progress.getAttribute("title");
    expect(title).toMatch(/^Stage: Build 2h 0/);
    expect(title).toContain("| Gate tries ");
    await expect(row.locator(".session-row__select")).toHaveAccessibleDescription(title!);

    const box = await text.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: el.getBoundingClientRect().height,
      fontSize: parseFloat(getComputedStyle(el).fontSize),
      overflow: getComputedStyle(el).textOverflow,
    }));
    expect(box.scrollWidth).toBeGreaterThan(box.clientWidth);
    expect(box.overflow).toBe("ellipsis");
    expect(box.height).toBeLessThan(box.fontSize * 2);
    expect(await computed(progress, "grid-row-start")).toBe("5");
    expect(await computed(progress, "font-style")).toBe("normal");
    await expect(progress.getByTestId("task-progress-loop")).toHaveCount(0);

    for (const title of [
      WORKER_TITLE.replace("Implementer: TASK-9: ", "Implementer: "),
      PLAIN_TITLE,
    ])
      await expect(
        window.locator(".session-row", { hasText: title }).getByTestId("task-progress"),
      ).toHaveCount(0);
    await expect(
      window
        .locator(".session-row")
        .filter({ has: window.locator(".session-row__stage--review") })
        .getByTestId("task-progress"),
    ).toHaveCount(0);

    await writeIn(lead, "src/new.ts", "export {};\n");
    await git(lead, ["add", "-A"]);
    await git(lead, ["commit", "-m", "new"]);
    await tickTaskProgress(harness);
    await expect(text).toContainText("commit 0m ago");

    await writeState(lead, { stage: "discuss", taskName: "Roll up" });
    await tickTaskProgress(harness);
    await expect(progress).toHaveCount(0);
    void done;
  } finally {
    await harness.close();
  }
});

test("the loop mark shows while a check keeps failing and goes after a pass", async () => {
  test.setTimeout(180_000);
  const { harness, window, lead, tree } = await launch();
  try {
    const now = Date.now();
    const run = (exitCode: number, t: string, ago: number): Run => ({
      command: "check-B",
      exitCode,
      tree: t,
      at: now - ago * MIN,
    });
    await writeLedger(lead, [
      { command: "check-A", exitCode: 0, tree, at: now - 12 * MIN },
      run(1, "tree-1", 30),
      run(1, "tree-2", 20),
      run(1, "tree-3", 10),
    ]);
    await tickTaskProgress(harness);
    const row = leadRow(window);
    const mark = row.getByTestId("task-progress-loop");
    const expected = "Failed on 3 code versions, no pass since: Beta scenario";
    await expect(mark).toHaveCount(1);
    expect(await computed(mark, "color")).toBe(await warningColor(window));
    await expect(mark).toHaveAttribute("title", expected);
    await expect(mark).toHaveAccessibleName(expected);
    expect(
      await row
        .getByTestId("task-progress")
        .locator(".session-row__task-progress-text")
        .textContent(),
    ).not.toContain("Failed");

    await writeLedger(lead, [
      { command: "check-A", exitCode: 0, tree, at: now - 12 * MIN },
      run(1, "tree-1", 30),
      run(1, "tree-2", 20),
      run(1, "tree-3", 10),
      run(0, "tree-4", 1),
    ]);
    await tickTaskProgress(harness);
    await expect(mark).toHaveCount(0);
    await expect(row.getByTestId("task-progress")).toHaveCount(1);
  } finally {
    await harness.close();
  }
});
