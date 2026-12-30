import { execFile } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { DesktopAppState } from "../../contracts/desktop-state";
import {
  createNamedThread,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  waitForWorkspaceByPath,
  type DesktopHarness,
} from "../helpers/electron-app";
import { seedScriptedModelAgentDir } from "../helpers/scripted-model";
import { startScriptedOpenAiServer } from "../helpers/scripted-openai-server";

const execFileAsync = promisify(execFile);

type Hooks = Record<string, (...args: never[]) => unknown>;

function callHook<T>(harness: DesktopHarness, name: string): Promise<T> {
  return harness.electronApp.evaluate((_electron, hook: string) => {
    const hooks = (globalThis as unknown as { __PI_APP_TEST_HOOKS: Hooks }).__PI_APP_TEST_HOOKS;
    return (hooks[hook] as () => unknown)() as never;
  }, name) as Promise<T>;
}

function sessionOf(state: DesktopAppState, ref: SessionRef) {
  return state.workspaces
    .find((workspace) => workspace.id === ref.workspaceId)
    ?.sessions.find((session) => session.id === ref.sessionId);
}

async function selectedRef(window: Page): Promise<SessionRef> {
  const state = await getDesktopState(window);
  return { workspaceId: state.selectedWorkspaceId, sessionId: state.selectedSessionId };
}

async function pickModel(window: Page, ref: SessionRef, modelId: string) {
  return window.evaluate(
    async ({ ref: target, modelId: model }) => {
      const timeout = new Promise<"timeout">((resolve) =>
        setTimeout(() => resolve("timeout"), 2000),
      );
      const call = globalThis.window.piApp.setSessionModel(
        target.workspaceId,
        target.sessionId,
        "openai",
        model,
      );
      const started = performance.now();
      const answer = await Promise.race([call, timeout]);
      return { timedOut: answer === "timeout", ms: performance.now() - started };
    },
    { ref, modelId },
  );
}

test("an archive held in its run stop leaves start thread and a model pick free", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  await seedAgentDir(agentDir);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [await makeWorkspace("slow-archive")],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  try {
    await createNamedThread(window, "Thread A");
    const refA = await selectedRef(window);
    await createNamedThread(window, "Thread B");
    const refB = await selectedRef(window);
    const rootWorkspaceId = (await getDesktopState(window)).workspaces[0]!.id;

    await callHook(harness, "holdSlowSteps");
    await window.evaluate((target) => {
      (globalThis as unknown as { archiving: Promise<unknown> }).archiving =
        globalThis.window.piApp.archiveSession(target);
    }, refA);
    await expect.poll(() => callHook<boolean>(harness, "slowStepHeld")).toBe(true);

    const start = await window.evaluate(
      async (input) => {
        const timeout = new Promise<"timeout">((resolve) =>
          setTimeout(() => resolve("timeout"), 2000),
        );
        const started = performance.now();
        const answer = await Promise.race([globalThis.window.piApp.startThread(input), timeout]);
        return {
          ms: performance.now() - started,
          activeView: answer === "timeout" ? undefined : answer.activeView,
          prompts: answer === "timeout" ? [] : answer.threadStarts.map((entry) => entry.prompt),
          statuses: answer === "timeout" ? [] : answer.threadStarts.map((entry) => entry.status),
        };
      },
      { rootWorkspaceId, environment: "local" as const, prompt: "while archiving" },
    );
    expect(start.ms).toBeLessThan(150);
    expect(start.activeView).toBe("thread-start");
    expect(start.prompts).toContain("while archiving");
    expect(start.statuses).toContain("running");

    const pick = await pickModel(window, refB, "gpt-4o");
    expect(pick.timedOut).toBe(false);
    await expect
      .poll(async () => sessionOf(await getDesktopState(window), refB)?.config?.modelId)
      .toBe("gpt-4o");
    expect(await callHook<boolean>(harness, "slowStepHeld")).toBe(true);

    await callHook(harness, "releaseSlowSteps");
    await window.evaluate(
      () => (globalThis as unknown as { archiving: Promise<unknown> }).archiving,
    );
    await expect
      .poll(async () => sessionOf(await getDesktopState(window), refA)?.archivedAt)
      .toBeTruthy();
  } finally {
    await callHook(harness, "releaseSlowSteps").catch(() => undefined);
    await harness.close();
  }
});

test("fork, skill toggle, worktree removal and runtime reload leave the queue free", async () => {
  test.setTimeout(240_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeGitWorkspace("slow-actions");
  await execFileAsync("git", ["config", "--local", "lifecycle.setup", "declined"], {
    cwd: project,
  });
  await mkdir(join(project, ".agents", "skills", "demo-skill"), { recursive: true });
  await writeFile(
    join(project, ".agents", "skills", "demo-skill", "SKILL.md"),
    "# Demo Skill\n\nUse this skill when the user wants a short demo workflow.\n",
    "utf8",
  );
  const server = await startScriptedOpenAiServer(() => ({ text: "ok" }));
  const agentDir = await seedScriptedModelAgentDir(userDataDir, server.baseUrl);
  const harness = await launchDesktop(userDataDir, {
    agentDir,
    initialWorkspaces: [project],
    scrubProviderEnv: true,
    testMode: "background",
  });
  const window = await harness.firstWindow();
  try {
    const root = await waitForWorkspaceByPath(window, project);
    await window.evaluate((input) => globalThis.window.piApp.startThread(input), {
      rootWorkspaceId: root.id,
      environment: "local" as const,
      prompt: "Say something",
    });
    await expect
      .poll(async () => (await getDesktopState(window)).activeView, { timeout: 30_000 })
      .toBe("threads");
    const source = await selectedRef(window);
    await expect
      .poll(async () => sessionOf(await getDesktopState(window), source)?.status, {
        timeout: 60_000,
      })
      .toBe("idle");
    await expect
      .poll(async () => sessionOf(await getDesktopState(window), source)?.preview ?? "")
      .not.toBe("");

    const duringHold = async (
      start: (page: Page) => Promise<void>,
      finish: () => Promise<void>,
      whileHeld: () => Promise<void> = async () => undefined,
    ) => {
      await callHook(harness, "holdSlowSteps");
      await start();
      await expect.poll(() => callHook<boolean>(harness, "slowStepHeld")).toBe(true);
      const pick = await window.evaluate(async (target) => {
        const timeout = new Promise<"timeout">((resolve) =>
          setTimeout(() => resolve("timeout"), 2000),
        );
        const answer = await Promise.race([
          globalThis.window.piApp.setSessionModel(
            target.workspaceId,
            target.sessionId,
            "scripted-test",
            "scripted",
          ),
          timeout,
        ]);
        return answer === "timeout" ? "timeout" : "answered";
      }, source);
      expect(pick).toBe("answered");
      await whileHeld();
      expect(await callHook<boolean>(harness, "slowStepHeld")).toBe(true);
      await callHook(harness, "releaseSlowSteps");
      await finish();
    };

    const forkInput = {
      sourceWorkspaceId: source.workspaceId,
      sourceSessionId: source.sessionId,
      rootWorkspaceId: root.id,
      environment: "worktree" as const,
      userMessageIndex: 0,
      position: "after" as const,
    };
    await duringHold(
      () =>
        window.evaluate((input) => {
          (globalThis as unknown as { pending: Promise<unknown> }).pending =
            globalThis.window.piApp.forkThread(input);
        }, forkInput),
      async () => undefined,
      // The fork answers before its slow part ends.
      async () => {
        const starts = await window.evaluate(() =>
          Promise.race([
            (globalThis as unknown as { pending: Promise<DesktopAppState> }).pending.then((state) =>
              state.threadStarts.map((entry) => entry.status),
            ),
            new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 2000)),
          ]),
        );
        expect(starts).toEqual(["running"]);
      },
    );
    // The fork finishes on its own after the hold is released.
    await expect
      .poll(async () => (await getDesktopState(window)).threadStarts.length, { timeout: 30_000 })
      .toBe(0);
    await expect.poll(async () => (await selectedRef(window)).sessionId).not.toBe(source.sessionId);
    const forked = await selectedRef(window);
    const worktree = (await getDesktopState(window)).workspaces.find(
      (workspace) => workspace.id === forked.workspaceId,
    )!;
    expect(worktree.kind).toBe("worktree");

    const skillPath = join(project, ".agents", "skills", "demo-skill", "SKILL.md");
    await duringHold(
      () =>
        window.evaluate(
          ([workspaceId, filePath]) => {
            (globalThis as unknown as { pending: Promise<unknown> }).pending =
              globalThis.window.piApp.setSkillEnabled(workspaceId!, filePath!, false);
          },
          [root.id, skillPath],
        ),
      async () => {
        await window.evaluate(
          () => (globalThis as unknown as { pending: Promise<unknown> }).pending,
        );
        const skills = (await getDesktopState(window)).runtimeByWorkspace[root.id]?.skills ?? [];
        const skill = skills.find((entry) => entry.name === "demo-skill");
        expect(skill?.enabled).toBe(false);
      },
    );

    await duringHold(
      () =>
        window.evaluate((workspaceId) => {
          (globalThis as unknown as { pending: Promise<unknown> }).pending =
            globalThis.window.piApp.refreshRuntime(workspaceId);
        }, root.id),
      async () => {
        const answered = await window.evaluate(
          () => (globalThis as unknown as { pending: Promise<DesktopAppState> }).pending,
        );
        expect(answered.lastError ?? "").toBe("");
      },
    );

    await duringHold(
      () =>
        window.evaluate(
          (input) => {
            (globalThis as unknown as { pending: Promise<unknown> }).pending =
              globalThis.window.piApp.removeWorktree(input);
          },
          { workspaceId: root.id, worktreeId: worktree.path },
        ),
      async () => {
        await window.evaluate(
          () => (globalThis as unknown as { pending: Promise<unknown> }).pending,
        );
        await expect
          .poll(
            async () =>
              (await getDesktopState(window)).workspaces.find((entry) => entry.id === worktree.id)
                ?.worktreeRemoved,
          )
          .toBe(true);
        expect(
          await stat(worktree.path).then(
            () => true,
            () => false,
          ),
        ).toBe(false);
      },
    );
  } finally {
    await callHook(harness, "releaseSlowSteps").catch(() => undefined);
    await harness.close();
    await server.close();
  }
});
