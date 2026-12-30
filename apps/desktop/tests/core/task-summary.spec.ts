import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import {
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  makeGitWorkspace,
  startThreadFromSurface,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import {
  createChild,
  selectedRef,
  startStopWorkRig,
  userMessages,
  type StopWorkRig,
} from "../helpers/stop-work-rig";

const run = promisify(execFile);
const SHOTS = join(__dirname, "..", "..", "..", "..", ".artifacts", "task-summary");
const LEAD_TITLE = "[Build] TASK-77: Ship it";
const TASK_STATE = {
  stage: "build",
  taskName: "Ship it",
  backlogTask: "TASK-77",
  change: "ship-it",
};

const pr = (number: number, state: string, isDraft: boolean) => ({
  number,
  url: `https://github.com/acme/widgets/pull/${number}`,
  state,
  isDraft,
});

async function makeProject(name: string, openspec: boolean): Promise<string> {
  const repo = await makeGitWorkspace(name);
  if (openspec) {
    await mkdir(join(repo, "openspec"), { recursive: true });
    await writeFile(join(repo, "openspec", "config.yaml"), "schema: spec-driven\n");
    await run("git", ["add", "."], { cwd: repo });
    await run("git", ["commit", "-m", "Use OpenSpec"], { cwd: repo });
  }
  return repo;
}

/** A fake `gh` first on PATH. `body` is the body of a `case "$*" in ... esac`. */
async function fakeGh(body: string): Promise<Record<string, string>> {
  const bin = await mkdtemp(join(tmpdir(), "pi-fake-gh-"));
  await writeFile(
    join(bin, "gh"),
    ["#!/bin/sh", 'case "$*" in', body, "  *) exit 1 ;;", "esac", ""].join("\n"),
    { mode: 0o755 },
  );
  return { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, PI_APP_TEST_EXACT_PATH: "1" };
}

const NO_PRS = `  "pr list"*) echo '[]' ;;`;

async function startRig(
  project: string,
  envOverrides?: Record<string, string>,
  reply: Parameters<typeof startStopWorkRig>[0]["reply"] = () => ({ text: "Done." }),
): Promise<StopWorkRig> {
  const rig = await startStopWorkRig({
    workspacePath: project,
    reply,
    ...(envOverrides ? { envOverrides } : {}),
  });
  await waitForWorkspaceByPath(rig.window, project);
  return rig;
}

async function sendMessage(window: Page, text: string): Promise<void> {
  await window.getByTestId("composer").click();
  await window.keyboard.type(text);
  await window.keyboard.press("Enter");
}

async function waitForReplies(window: Page, count: number): Promise<void> {
  await expect(window.locator(".timeline-item--assistant")).toHaveCount(count, { timeout: 60_000 });
}

async function startWorktreeThread(window: Page, prompt: string): Promise<SessionRef> {
  await startThreadFromSurface(window, { environment: "worktree", prompt });
  await waitForReplies(window, 1);
  return selectedRef(window);
}

/** Overwrites the task state of the selected worktree and sends a message so the lead is renamed. */
async function nameLead(window: Page): Promise<void> {
  const state = await getDesktopState(window);
  const workspace = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
  await expect
    .poll(() =>
      readFile(
        join(workspace.path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
        "utf8",
      ).catch(() => ""),
    )
    .toContain("discuss");
  await writeFile(
    join(workspace.path, ".pi-gui", "bundled-plugins", "lifecycle", "state.json"),
    JSON.stringify(TASK_STATE),
  );
  await sendMessage(window, "Name the task.");
  await expect
    .poll(
      async () => {
        const current = await getDesktopState(window);
        return current.workspaces
          .find((entry) => entry.id === current.selectedWorkspaceId)
          ?.sessions.find((session) => session.id === current.selectedSessionId)?.title;
      },
      { timeout: 60_000 },
    )
    .toBe(LEAD_TITLE);
  await waitForReplies(window, 2);
}

async function selectThread(window: Page, ref: SessionRef, byKeyboard = false): Promise<void> {
  const select = window.locator(
    `.session-row[data-session-id="${ref.sessionId}"] .session-row__select`,
  );
  if (byKeyboard) {
    await select.focus();
    await window.keyboard.press("Enter");
  } else {
    await select.click();
  }
  await expect.poll(async () => (await selectedRef(window)).sessionId).toBe(ref.sessionId);
}

async function setTheme(window: Page, variant: "light" | "dark"): Promise<void> {
  await window.keyboard.press(desktopShortcut(","));
  await expect(window.getByTestId("settings-surface")).toBeVisible();
  await window.getByRole("button", { name: "Appearance", exact: true }).click();
  await window
    .getByRole("radio", { name: variant === "light" ? "Light" : "Dark", exact: true })
    .click();
  await window.getByRole("button", { name: "Back to app" }).click();
  await expect(window.locator(".main")).toBeVisible();
  await expect
    .poll(() => window.evaluate(() => document.documentElement.classList.contains("dark")))
    .toBe(variant === "dark");
}

const button = (window: Page) => window.getByTestId("topbar-task-summary");
const card = (window: Page) => window.getByTestId("task-summary");
const row = (window: Page, name: string) =>
  card(window).locator(`[data-row="${name}"] .task-summary__value`);
const section = (window: Page, name: string) => card(window).locator(`[data-section="${name}"]`);

async function openCard(window: Page): Promise<void> {
  await button(window).click();
  await expect(card(window)).toBeVisible();
  await expect(button(window)).toHaveAttribute("aria-expanded", "true");
}

async function expectClosed(window: Page): Promise<void> {
  await expect(card(window)).toHaveCount(0);
  await expect(button(window)).toHaveAttribute("aria-expanded", "false");
}

async function screenshot(window: Page, name: string): Promise<void> {
  await expect(card(window)).not.toContainText("Counting...");
  await mkdir(SHOTS, { recursive: true });
  const path = join(SHOTS, name);
  await rm(path, { force: true });
  await window.screenshot({ path, animations: "disabled" });
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(bytes.length).toBeGreaterThan(1000);
}

async function expectRows(window: Page, rows: Record<string, string | RegExp>): Promise<void> {
  for (const [name, value] of Object.entries(rows))
    await expect(row(window, name)).toHaveText(value);
}

test("a plain thread shows its environment and chat only", async () => {
  test.setTimeout(180_000);
  const project = await makeProject("task-summary-plain", false);
  const rig = await startRig(project);
  const { window } = rig;
  try {
    await startThreadFromSurface(window, { prompt: "Hello" });
    await waitForReplies(window, 1);

    await openCard(window);
    await button(window).click();
    await expectClosed(window);
    await openCard(window);
    await window.keyboard.press("Escape");
    await expectClosed(window);
    await openCard(window);
    await window.getByTestId("transcript").click({ position: { x: 5, y: 5 } });
    await expectClosed(window);

    for (const variant of ["light", "dark"] as const) {
      await setTheme(window, variant);
      await openCard(window);
      await expectRows(window, {
        environment: "Local",
        repository: basename(project),
        branch: "main",
      });
      await expect(section(window, "chat")).toBeVisible();
      await expect(section(window, "work")).toHaveCount(0);
      await expect(section(window, "pull-requests")).toHaveCount(0);
      await screenshot(window, `plain-thread-${variant}.png`);
      await button(window).click();
      await expectClosed(window);
    }
  } finally {
    await rig.close();
  }
});

test("a Local thread in a sub-folder of a checkout shows its branch", async () => {
  test.setTimeout(180_000);
  const repo = await makeProject("task-summary-subfolder", false);
  const sub = join(repo, "packages");
  await mkdir(sub);
  await writeFile(join(sub, "index.txt"), "x\n");
  await run("git", ["add", "."], { cwd: repo });
  await run("git", ["commit", "-m", "Add a package"], { cwd: repo });
  const rig = await startRig(sub);
  const { window } = rig;
  try {
    await startThreadFromSurface(window, { prompt: "Hello" });
    await waitForReplies(window, 1);
    await openCard(window);
    await expectRows(window, { environment: "Local", branch: "main" });
  } finally {
    await rig.close();
  }
});

test("the card stays under its button inside the conversation column", async () => {
  test.setTimeout(180_000);
  const project = await makeProject("task-summary-clip", false);
  const rig = await startRig(project);
  const { window } = rig;
  try {
    await startThreadFromSurface(window, { prompt: "Hello" });
    await waitForReplies(window, 1);
    await rig.harness.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(1000, 700);
    });
    await expect.poll(() => window.evaluate(() => globalThis.window.innerWidth)).toBe(1000);
    await openCard(window);
    await window.keyboard.press(desktopShortcut("Alt+b"));
    await expect(window.locator(".main--with-side-panel")).toBeVisible();
    await expect(card(window)).toBeVisible();
    const box = (await card(window).boundingBox())!;
    const topbar = (await window.getByTestId("topbar").boundingBox())!;
    const anchor = (await button(window).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(topbar.x);
    expect(box.x + box.width).toBeLessThanOrEqual(topbar.x + topbar.width);
    expect(box.y).toBeGreaterThanOrEqual(topbar.y + topbar.height);
    const center = anchor.x + anchor.width / 2;
    expect(center).toBeGreaterThan(box.x);
    expect(center).toBeLessThan(box.x + box.width);
    const covered = await window.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x!, y!)?.closest('[data-testid="task-summary"]') !== null,
      [box.x + 4, box.y + 20],
    );
    expect(covered).toBe(true);
  } finally {
    await rig.close();
  }
});

test("cost, subscription and turns", async () => {
  test.setTimeout(180_000);
  const project = await makeProject("task-summary-cost", false);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const rig = await startRig(project, undefined, async (request) => {
    if (userMessages(request).at(-1) === "Second") await held;
    return { text: "Done." };
  });
  const { window } = rig;
  try {
    await startThreadFromSurface(window, { prompt: "First" });
    await waitForReplies(window, 1);
    await sendMessage(window, "Second");
    await expect(
      window.getByTestId("transcript").getByText("Second", { exact: true }),
    ).toBeVisible();
    await expect(window.locator(".timeline-item--assistant")).toHaveCount(1);
    await openCard(window);
    await expectRows(window, { turns: "2" });
    await button(window).click();
    await expectClosed(window);
    release();
    await waitForReplies(window, 2);

    const ref = await selectedRef(window);
    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === ref.workspaceId)!;
    const emitUsage = async (subscription: boolean) => {
      const timestamp = new Date().toISOString();
      await emitTestSessionEvent(rig.harness, {
        type: "sessionUpdated",
        sessionRef: ref,
        timestamp,
        snapshot: {
          ref,
          workspace: {
            workspaceId: workspace.id,
            path: workspace.path,
            displayName: workspace.name,
          },
          title: workspace.sessions.find((session) => session.id === ref.sessionId)?.title ?? "",
          status: "idle",
          updatedAt: timestamp,
          usage: {
            context: { tokens: 1000, contextWindow: 200_000 },
            cache: {},
            totals: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, cost: 1.5 },
            subscription,
          },
        },
      });
    };
    await expect
      .poll(async () => {
        const current = await getDesktopState(window);
        return current.workspaces
          .find((entry) => entry.id === ref.workspaceId)
          ?.sessions.find((session) => session.id === ref.sessionId)?.status;
      })
      .toBe("idle");
    await emitUsage(false);
    await openCard(window);
    await expectRows(window, { turns: "2", cost: "$1.50" });
    await emitUsage(true);
    await expect(row(window, "cost")).toHaveText("Subscription");
    await expect(card(window)).toBeVisible();
  } finally {
    await rig.close();
  }
});

async function startTaskRig(name: string) {
  const env = await fakeGh(
    [
      `  "pr list"*) echo '${JSON.stringify([pr(7, "MERGED", false), pr(8, "OPEN", true)])}' ;;`,
    ].join("\n"),
  );
  const project = await makeProject(name, true);
  const rig = await startRig(project, env);
  const lead = await startWorktreeThread(rig.window, "Ship it");
  await nameLead(rig.window);
  return { rig, project, lead };
}

async function expectTaskCard(window: Page): Promise<void> {
  await expectRows(window, { task: "TASK-77", stage: "Build" });
  const section_ = section(window, "pull-requests");
  await expect(section_).toHaveAttribute("data-state", "listed");
  const items = section_.locator(".task-summary__pr");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveText("acme/widgets #7Merged");
  await expect(items.nth(1)).toHaveText("acme/widgets #8Draft");
}

test("a task lead shows its task, stage and pull requests", async () => {
  test.setTimeout(240_000);
  const { rig, project, lead } = await startTaskRig("task-summary-lead");
  const { window } = rig;
  try {
    const label = "A different checkout label";
    await window.evaluate(
      ([id, name]) => globalThis.window.piApp!.renameWorkspace(id!, name!),
      [lead.workspaceId, label],
    );
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces.find((entry) => entry.id === lead.workspaceId)
            ?.name,
      )
      .toBe(label);
    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === lead.workspaceId)!;
    expect(workspace.kind).toBe("worktree");
    const record = state.worktreesByWorkspace[workspace.rootWorkspaceId!]?.find(
      (entry) => entry.linkedWorkspaceId === lead.workspaceId,
    );
    expect(record?.branchName).toMatch(/^pi\/ship-it-/);
    expect(record?.name).toBeTruthy();
    expect(record?.name).not.toBe(label);
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((entry) => entry.sessions)
            .find((session) => session.id === lead.sessionId)?.pullRequests?.length,
        { timeout: 60_000 },
      )
      .toBe(2);

    for (const variant of ["light", "dark"] as const) {
      await setTheme(window, variant);
      await openCard(window);
      await expectRows(window, {
        environment: "Worktree",
        repository: basename(project),
        branch: record!.branchName!,
        worktree: record!.name,
      });
      await expectTaskCard(window);
      await screenshot(window, `task-thread-${variant}.png`);
      await button(window).click();
      await expectClosed(window);
    }

    await rig.harness.electronApp.evaluate(({ shell }) => {
      const globals = globalThis as typeof globalThis & { __opened?: string[] };
      globals.__opened = [];
      shell.openExternal = async (url: string) => {
        globals.__opened?.push(url);
      };
    });
    await openCard(window);
    await card(window)
      .getByRole("button", { name: /acme\/widgets #8/ })
      .click();
    await expect
      .poll(() =>
        rig.harness.electronApp.evaluate(
          () => (globalThis as typeof globalThis & { __opened?: string[] }).__opened ?? [],
        ),
      )
      .toEqual(["https://github.com/acme/widgets/pull/8"]);
  } finally {
    await rig.close();
  }
});

test("a worker shows its lead's task facts", async () => {
  test.setTimeout(240_000);
  const { rig, lead } = await startTaskRig("task-summary-worker");
  const { window } = rig;
  try {
    const created = await createChild(
      rig.harness,
      lead,
      "Role: implementer | Effort: low | Task: Ship it",
    );
    const worker: SessionRef = {
      workspaceId: lead.workspaceId,
      sessionId: String(created.details?.childSessionId),
    };
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((entry) => entry.sessions)
            .find((session) => session.id === lead.sessionId)?.pullRequests?.length,
        { timeout: 60_000 },
      )
      .toBe(2);

    const pill = (name: string) =>
      window.getByRole("tablist", { name: "Task threads" }).getByRole("tab", { name, exact: true });
    const selectByPill = async (name: string, ref: SessionRef) => {
      await pill(name).focus();
      await window.keyboard.press("Enter");
      await expect.poll(async () => (await selectedRef(window)).sessionId).toBe(ref.sessionId);
    };
    await openCard(window);
    await selectByPill("Implementer", worker);
    await expectClosed(window);
    await openCard(window);
    await expectTaskCard(window);
    await selectByPill("Lead", lead);
    await expectClosed(window);
    await selectByPill("Implementer", worker);
    await expectClosed(window);
  } finally {
    await rig.close();
  }
});

test("unknown and none look different", async () => {
  test.setTimeout(240_000);
  const log = join(await mkdtemp(join(tmpdir(), "pi-gh-log-")), "calls.log");
  const env = await fakeGh(
    [
      `  *"--head pi/unknown-pr-task-"*) echo "$*" >> '${log}'; exit 1 ;;`,
      `  "pr list"*) echo "$*" >> '${log}'; echo '[]' ;;`,
    ].join("\n"),
  );
  const project = await makeProject("task-summary-unknown", true);
  const rig = await startRig(project, env);
  const { window } = rig;
  try {
    // A task folder is tracked from the first state refresh after its state file appears, and only
    // a later run is sure to cause one, so each thread gets a second message.
    const unknown = await startWorktreeThread(window, "Unknown PR task");
    await sendMessage(window, "Again.");
    await waitForReplies(window, 2);
    const none = await startWorktreeThread(window, "No PR task");
    await sendMessage(window, "Again.");
    await waitForReplies(window, 2);
    for (const branch of ["unknown-pr-task", "no-pr-task"]) {
      await expect
        .poll(() => readFile(log, "utf8").catch(() => ""), { timeout: 60_000 })
        .toMatch(new RegExp(`pr list --head pi/${branch}-\\S+ --state all`));
    }
    await expect
      .poll(
        async () =>
          (await getDesktopState(window)).workspaces
            .flatMap((entry) => entry.sessions)
            .find((session) => session.id === none.sessionId)?.pullRequests,
        { timeout: 60_000 },
      )
      .toEqual([]);

    await selectThread(window, none);
    await openCard(window);
    const noneSection = section(window, "pull-requests");
    await expect(noneSection).toHaveAttribute("data-state", "none");
    await expect(noneSection).toContainText("No pull request");
    await expect(noneSection).not.toContainText("Unknown");
    await expect(card(window).locator('[data-row="task"], [data-row="stage"]')).toHaveCount(0);
    await screenshot(window, "pull-requests-none.png");
    await button(window).click();

    await selectThread(window, unknown);
    await openCard(window);
    const unknownSection = section(window, "pull-requests");
    await expect(unknownSection).toHaveAttribute("data-state", "unknown");
    await expect(unknownSection).toContainText("Unknown");
    await expect(unknownSection).not.toContainText("No pull request");
    await expect(card(window).locator('[data-row="task"], [data-row="stage"]')).toHaveCount(0);
    await screenshot(window, "pull-requests-unknown.png");
  } finally {
    await rig.close();
  }
});

test("files changed match the changes tool", async () => {
  test.setTimeout(240_000);
  const project = await makeProject("task-summary-files", true);
  const rig = await startRig(project);
  const { window } = rig;
  try {
    const lead = await startWorktreeThread(window, "Count files");
    const state = await getDesktopState(window);
    const workspace = state.workspaces.find((entry) => entry.id === lead.workspaceId)!;
    await writeFile(join(workspace.path, "a.txt"), "one\ntwo\nthree\n");
    await writeFile(join(workspace.path, "README.md"), "# changed\n");
    await run("git", ["add", "a.txt", "README.md"], { cwd: workspace.path });
    await run("git", ["commit", "-m", "Work"], { cwd: workspace.path });
    await writeFile(join(workspace.path, "scratch.txt"), "scratch\n");

    await button(window).focus();
    await window.keyboard.press("Enter");
    await expect(card(window)).toBeVisible();
    const openChanges = card(window).getByRole("button", { name: "Open Changes" });
    await expect(openChanges).toBeVisible();
    await window.keyboard.press("Tab");
    await expect(openChanges).toBeFocused();
    await window.keyboard.press("Escape");
    await expectClosed(window);
    await expect(button(window)).toBeFocused();

    await openCard(window);
    await expect(row(window, "files")).toHaveText("2 files +4 -1 vs main");
    await card(window).getByRole("button", { name: "Open Changes" }).click();
    await expectClosed(window);

    await expect(window.getByTestId("review-line-totals")).toHaveText("+4-1");
    await expect(window.getByLabel("Base branch")).toHaveValue("main");
    const listed = window.locator('[data-testid^="diff-panel-reviewed-"]');
    await expect(listed).toHaveCount(2);
    await expect(window.getByTestId("diff-panel-reviewed-a.txt")).toHaveCount(1);
    await expect(window.getByTestId("diff-panel-reviewed-README.md")).toHaveCount(1);
    await expect(window.getByTestId("diff-panel-reviewed-scratch.txt")).toHaveCount(0);
  } finally {
    await rig.close();
  }
});
