import { chmod, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import type { LagSummaryRecord } from "../../electron/diagnostics/lag-probe-format";
import {
  createNamedThread,
  getDesktopState,
  getMainChildRecords,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  openStartupProblems,
} from "../helpers/electron-app";
import { readRecordings } from "../helpers/lag-probe-records";

const SUMMARY_INTERVAL_MS = 250;

async function mainSummaries(userDataDir: string): Promise<LagSummaryRecord[]> {
  const records = await readRecordings(userDataDir);
  return records.filter(
    (record): record is LagSummaryRecord => record.type === "summary" && record.process === "main",
  );
}

const uiStateWrites = (summary: LagSummaryRecord): number =>
  summary.sections["ui-state.write"]?.calls ?? 0;

test("typing 50 characters saves ui state at most twice", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("ui-state-typing");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
    envOverrides: {
      PI_GUI_LAG_PROBE: "1",
      PI_APP_TEST_LAG_PROBE_INTERVAL_MS: String(SUMMARY_INTERVAL_MS),
    },
  });
  try {
    const window = await harness.firstWindow();
    await createNamedThread(window, "Typing thread");
    const composer = window.getByTestId("composer");
    await expect(composer).toBeVisible();

    await expect
      .poll(
        async () => {
          const recent = (await mainSummaries(userDataDir)).filter(
            (summary) => summary.at > Date.now() - 1_000,
          );
          return recent.length >= 3 && recent.every((summary) => uiStateWrites(summary) === 0);
        },
        { timeout: 30_000 },
      )
      .toBe(true);

    const typed = "x".repeat(50);
    const startedAt = Date.now();
    await composer.click();
    await composer.pressSequentially(typed, { delay: 100 });
    await expect
      .poll(async () => readFile(join(userDataDir, "ui-state.json"), "utf8"), { timeout: 15_000 })
      .toContain(typed);
    await window.waitForTimeout(2_000);
    const finishedAt = Date.now();
    await expect
      .poll(async () => (await mainSummaries(userDataDir)).some((s) => s.at > finishedAt), {
        timeout: 10_000,
      })
      .toBe(true);

    const covered = (await mainSummaries(userDataDir)).filter(
      (summary) => summary.at > startedAt && summary.at - summary.intervalMs < finishedAt,
    );
    const saves = covered.reduce((total, summary) => total + uiStateWrites(summary), 0);
    expect(saves).toBeGreaterThanOrEqual(1);
    expect(saves).toBeLessThanOrEqual(2);
  } finally {
    await harness.close();
  }
});

function seededChild(
  workspacePath: string,
  parentSessionId: string,
  childSessionId: string,
  title: string,
): OrchestrationChildThread {
  const iso = new Date("2026-01-01T00:00:00.000Z").toISOString();
  return {
    id: "child-0",
    parentWorkspaceId: workspacePath,
    parentSessionId,
    childWorkspaceId: workspacePath,
    childSessionId,
    title,
    goal: "persistence goal",
    status: "complete",
    latestTranscript: "fixture",
    transcript: [],
    evidence: [],
    createdAt: iso,
    updatedAt: iso,
  };
}

async function readUiState(userDataDir: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(userDataDir, "ui-state.json"), "utf8")) as Record<
    string,
    unknown
  >;
}

async function launchSeeded(userDataDir: string, agentDir: string, workspacePath: string) {
  return launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [workspacePath],
    testMode: "background",
    scrubProviderEnv: true,
  });
}

test("drafts, settings and child changes survive a quit right after the change", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir("pi-ui-state-quit-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await realpath(await makeWorkspace("ui-state-quit"));
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const parent = await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: "Parent thread",
    userText: "persistence",
    assistantText: "Parent reply",
  });
  const child = await seedNamedTextSessionFixture(agentDir, workspacePath, {
    title: "Child thread",
    userText: "persistence",
    assistantText: "Child reply",
  });
  await mkdir(join(userDataDir, "orchestration-children"), { recursive: true });
  await writeFile(
    join(userDataDir, "orchestration-children", "child-0.json"),
    `${JSON.stringify({
      version: 1,
      child: seededChild(workspacePath, parent.sessionId, child.sessionId, "Child thread"),
    })}\n`,
  );
  await writeFile(
    join(userDataDir, "ui-state.json"),
    JSON.stringify({
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: parent.sessionId,
    }),
  );

  const firstRun = await launchSeeded(userDataDir, agentDir, workspacePath);
  try {
    const window = await firstRun.firstWindow();
    // Scheduled saves are dropped from here on, so only the quit can write the changes.
    await firstRun.electronApp.evaluate(() => {
      (
        globalThis as unknown as {
          __PI_APP_TEST_HOOKS: { holdScheduledUiStateSaves(): void };
        }
      ).__PI_APP_TEST_HOOKS.holdScheduledUiStateSaves();
    });
    const row = (title: string) => window.locator(".session-row", { hasText: title });
    await window.getByRole("button", { name: "Expand children of Parent thread" }).click();
    await row("Child thread").click({ button: "right" });
    await row("Child thread")
      .getByRole("menu")
      .getByRole("button", { name: "Rename thread" })
      .click();
    const input = window.getByRole("textbox", { name: "Rename thread Child thread" });
    await input.fill("Renamed child");
    await input.press("Enter");
    await expect(row("Renamed child")).toBeVisible();

    await row("Parent thread").click();
    const composer = window.getByTestId("composer");
    // The composer is sometimes reset right after the fill; fill again then.
    await expect(async () => {
      await composer.fill("draft survives restart");
      await expect
        .poll(async () => (await getDesktopState(window)).composerDraft, { timeout: 2_000 })
        .toBe("draft survives restart");
    }).toPass({ timeout: 15_000 });
    await window.getByTestId("sidebar-toggle").click();
    await expect.poll(async () => (await getDesktopState(window)).sidebarCollapsed).toBe(true);
    await expect
      .poll(async () => (await getDesktopState(window)).composerDraft)
      .toBe("draft survives restart");

    // Longer than the scheduler's 1 s limit: a scheduled save would have written by now.
    await window.waitForTimeout(1_500);
    const uiStateText = await readFile(join(userDataDir, "ui-state.json"), "utf8");
    expect(JSON.parse(uiStateText)).not.toHaveProperty("sidebarCollapsed");
    expect(uiStateText).not.toContain("draft survives restart");
    const childBeforeQuit = JSON.parse(
      await readFile(join(userDataDir, "orchestration-children", "child-0.json"), "utf8"),
    ) as { child: OrchestrationChildThread };
    expect(childBeforeQuit.child.title).toBe("Child thread");
  } finally {
    await firstRun.close();
  }

  const childFile = JSON.parse(
    await readFile(join(userDataDir, "orchestration-children", "child-0.json"), "utf8"),
  ) as { child: OrchestrationChildThread };
  expect(childFile.child.title).toBe("Renamed child");
  const saved = await readUiState(userDataDir);
  expect(saved).not.toHaveProperty("orchestrationChildren");

  const secondRun = await launchSeeded(userDataDir, agentDir, workspacePath);
  try {
    const window: Page = await secondRun.firstWindow();
    await expect(window.getByTestId("composer")).toHaveValue("draft survives restart");
    const state = await getDesktopState(window);
    expect(state.sidebarCollapsed).toBe(true);
    expect((await getMainChildRecords(secondRun)).map((entry) => entry.title)).toEqual([
      "Renamed child",
    ]);
  } finally {
    await secondRun.close();
  }
});

test("children in an older ui-state file move into the child store", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir("pi-ui-state-migrate-");
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await realpath(await makeWorkspace("ui-state-migrate"));
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  const seed = async (title: string) =>
    seedNamedTextSessionFixture(agentDir, workspacePath, {
      title,
      userText: "migration",
      assistantText: `${title} reply`,
    });
  const parent = await seed("Migration parent");
  const sessions = [await seed("Child A"), await seed("Child B"), await seed("Child C")];
  const childOf = (index: number, goal: string): OrchestrationChildThread => ({
    ...seededChild(
      workspacePath,
      parent.sessionId,
      sessions[index]!.sessionId,
      `Child ${"ABC"[index]}`,
    ),
    id: `child-${"abc"[index]}`,
    goal,
    createdAt: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
  });
  const legacyBytes = `${JSON.stringify(
    {
      version: 19,
      selectedWorkspaceId: workspacePath,
      selectedSessionId: parent.sessionId,
      composerDraftsBySession: { [`${workspacePath}:${sessions[1]!.sessionId}`]: "legacy draft" },
      orchestrationChildren: [
        childOf(0, "Legacy goal"),
        childOf(1, "Goal B"),
        childOf(2, "Goal C"),
      ],
    },
    null,
    2,
  )}\n`;
  // A first start lists the seeded threads in the catalog; saved drafts of unlisted threads are dropped.
  const warmUp = await launchSeeded(userDataDir, agentDir, workspacePath);
  try {
    const window = await warmUp.firstWindow();
    await expect(window.locator(".session-row", { hasText: "Migration parent" })).toBeVisible();
  } finally {
    await warmUp.close();
  }
  await writeFile(join(userDataDir, "ui-state.json"), legacyBytes);
  await mkdir(join(userDataDir, "orchestration-children"), { recursive: true });
  await writeFile(
    join(userDataDir, "orchestration-children", "child-a.json"),
    `${JSON.stringify({ version: 1, child: childOf(0, "Stored goal") })}\n`,
  );

  // A read-only store folder makes the child writes fail: ui-state.json must keep the children.
  const storeFolder = join(userDataDir, "orchestration-children");
  await chmod(storeFolder, 0o555);
  try {
    const readOnlyRun = await launchSeeded(userDataDir, agentDir, workspacePath);
    try {
      const window = await readOnlyRun.firstWindow();
      await expect(await openStartupProblems(window)).toContainText("could not be fully migrated");
      await window.keyboard.press("Escape");
    } finally {
      await readOnlyRun.close();
    }
    expect(await readFile(join(userDataDir, "ui-state.json"), "utf8")).toBe(legacyBytes);
    expect(
      (await readdir(userDataDir)).filter((name) => name.startsWith("ui-state.pre-child-store.")),
    ).toEqual([]);
  } finally {
    await chmod(storeFolder, 0o755);
  }

  const firstRun = await launchSeeded(userDataDir, agentDir, workspacePath);
  try {
    await firstRun.firstWindow();
    await expect
      .poll(async () => "orchestrationChildren" in (await readUiState(userDataDir)), {
        timeout: 30_000,
      })
      .toBe(false);
  } finally {
    await firstRun.close();
  }

  const afterFirst = await readUiState(userDataDir);
  expect(afterFirst.version).toBe(19);
  expect(afterFirst).not.toHaveProperty("orchestrationChildren");
  expect(afterFirst.composerDraftsBySession).toEqual({
    [`${workspacePath}:${sessions[1]!.sessionId}`]: "legacy draft",
  });
  const childFiles = (await readdir(join(userDataDir, "orchestration-children")))
    .filter((name) => name.endsWith(".json"))
    .sort();
  expect(childFiles).toEqual(["child-a.json", "child-b.json", "child-c.json"]);
  const copies = (await readdir(userDataDir)).filter((name) =>
    /^ui-state\.pre-child-store\..+\.json$/.test(name),
  );
  expect(copies).toHaveLength(1);
  expect(await readFile(join(userDataDir, copies[0]!), "utf8")).toBe(legacyBytes);

  const secondRun = await launchSeeded(userDataDir, agentDir, workspacePath);
  try {
    const window = await secondRun.firstWindow();
    await window.getByRole("button", { name: "Expand children of Migration parent" }).click();
    await window.locator(".session-row", { hasText: "Child B" }).click();
    await expect(window.getByTestId("composer")).toHaveValue("legacy draft");
    const goals = Object.fromEntries(
      (await getMainChildRecords(secondRun)).map((c) => [c.id, c.goal]),
    );
    expect(goals).toEqual({
      "child-a": "Stored goal",
      "child-b": "Goal B",
      "child-c": "Goal C",
    });
  } finally {
    await secondRun.close();
  }
});
