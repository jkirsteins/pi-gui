/**
 * One run of the lag workload: normal use of the app against a scripted model, with the lag
 * probe on. It drives the app only through its window, files on disk and the scripted model.
 *
 *   PI_GUI_LAG_WORKLOAD_SIZE=smoke|full  PI_GUI_LAG_WORKLOAD_OUT=<folder>
 *   PI_GUI_LAG_WORKLOAD_USER_DATA=<folder>  PI_GUI_LAG_WORKLOAD_LABEL=<text>
 *
 * Run it through `pnpm --dir apps/desktop run perf:lag-workload`.
 */
import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";
import {
  makeGitWorkspace,
  seedLongSessionFixture,
  startThreadFromSurface,
  waitForTimelineLayout,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";
import type { ScriptedChatRequest } from "../helpers/scripted-openai-server";
import { makeLifecycleTaskWorktree, startStopWorkRig } from "../helpers/stop-work-rig";
import type { LagRecord } from "../../electron/diagnostics/lag-probe-format";

const run = promisify(execFile);

interface WorkloadSize {
  readonly longThreads: number;
  readonly longThreadMessages: number;
  readonly streamingThreads: number;
  readonly streamChunks: number;
  readonly switches: number;
  readonly lifecycleTurns: number;
  readonly typedCharacters: number;
}

const SIZES: Record<"full" | "smoke", WorkloadSize> = {
  full: {
    longThreads: 8,
    longThreadMessages: 300,
    streamingThreads: 4,
    streamChunks: 600,
    switches: 20,
    lifecycleTurns: 3,
    typedCharacters: 200,
  },
  smoke: {
    longThreads: 3,
    longThreadMessages: 40,
    streamingThreads: 2,
    streamChunks: 100,
    switches: 4,
    lifecycleTurns: 1,
    typedCharacters: 20,
  },
};
const CHUNK_INTERVAL_MS = 15;

const sizeName = process.env.PI_GUI_LAG_WORKLOAD_SIZE === "smoke" ? "smoke" : "full";
const size = SIZES[sizeName];

/** The newest user message that carries a workload marker; the lifecycle adds messages of its own. */
function workloadTurn(request: ScriptedChatRequest): { prompt: string; toolResults: number } {
  let index = request.messages.length - 1;
  while (
    index >= 0 &&
    !(
      request.messages[index]?.role === "user" &&
      request.messages[index]?.content.includes("WORKLOAD ")
    )
  ) {
    index--;
  }
  const after = index < 0 ? [] : request.messages.slice(index + 1);
  return {
    prompt: request.messages[index]?.content ?? "",
    toolResults: after.filter((message) => message.role === "tool").length,
  };
}

async function sidebarRowCount(window: Page): Promise<number> {
  return window.locator(".session-row__select").count();
}

test("a lag workload run", async () => {
  test.setTimeout(sizeName === "smoke" ? 5 * 60_000 : 30 * 60_000);
  const outDir = process.env.PI_GUI_LAG_WORKLOAD_OUT ?? (await mkdtemp(join(tmpdir(), "lag-out-")));
  const userDataDir =
    process.env.PI_GUI_LAG_WORKLOAD_USER_DATA ?? (await mkdtemp(join(tmpdir(), "lag-user-data-")));
  const phases: { name: string; start: number; end: number }[] = [];
  const phase = async <T>(name: string, body: () => Promise<T>): Promise<T> => {
    const start = Date.now();
    const result = await body();
    phases.push({ name, start, end: Date.now() });
    return result;
  };

  const project = await makeGitWorkspace("lag-workload-project");
  const lifecycleWorktree = await makeLifecycleTaskWorktree("lag-workload-task");
  let streamGate: () => void = () => undefined;
  const streamsMayStart = new Promise<void>((resolve) => (streamGate = resolve));

  const reply = async (request: ScriptedChatRequest) => {
    const { prompt, toolResults } = workloadTurn(request);
    const stream = /WORKLOAD STREAM (\d+)/.exec(prompt);
    if (stream) {
      const toolDone = toolResults > 0;
      if (stream[1] === "1" && !toolDone) {
        return {
          tool: "bash",
          args: {
            command:
              "mkdir -p workload-output && for i in 1 2 3 4 5; do echo $i > workload-output/file-$i.txt; done",
          },
        };
      }
      await streamsMayStart;
      return {
        stream: Array.from({ length: size.streamChunks }, (_, index) => `word${index} `),
        intervalMs: CHUNK_INTERVAL_MS,
      };
    }
    const lifecycle = /WORKLOAD LIFECYCLE (\d+)/.exec(prompt);
    if (lifecycle) {
      const step = toolResults;
      if (step === 0) {
        return {
          tool: "write",
          args: { path: `notes-${lifecycle[1]}.txt`, content: "Lifecycle notes.\n" },
        };
      }
      if (step === 1) return { tool: "check_gate", args: { stage: "pr" } };
      return { text: `Lifecycle turn ${lifecycle[1]} done` };
    }
    return { text: "Scripted answer." };
  };

  const longTitles = Array.from(
    { length: size.longThreads },
    (_, index) => `Long thread ${index + 1}`,
  );
  const rig = await phase("startup", async () => {
    const started = await startStopWorkRig({
      workspacePath: project,
      extraWorkspaces: [lifecycleWorktree],
      userDataDir,
      reply,
      envOverrides: {
        PI_GUI_LAG_PROBE: "1",
        ...(sizeName === "smoke" ? { PI_APP_TEST_LAG_PROBE_INTERVAL_MS: "5000" } : {}),
      },
      seed: async (agentDir) => {
        for (const title of longTitles) {
          await seedLongSessionFixture(agentDir, project, {
            title,
            pairs: size.longThreadMessages / 2,
          });
        }
      },
    });
    await waitForWorkspaceByPath(started.window, project);
    await expect
      .poll(() => sidebarRowCount(started.window))
      .toBeGreaterThanOrEqual(size.longThreads);
    // Keeps a hidden window from being napped during minutes-long runs.
    await started.harness.electronApp.evaluate(({ powerSaveBlocker }) =>
      powerSaveBlocker.start("prevent-app-suspension"),
    );
    return started;
  });
  const { window, server } = rig;
  let closed = false;
  try {
    await phase("open-long-threads", async () => {
      for (const title of longTitles) {
        await window.locator(".session-row__select").filter({ hasText: title }).click();
        await expect(window.locator(".chat-header__title")).toHaveText(title);
        await waitForTimelineLayout(window);
      }
    });

    await phase("parallel-streaming", async () => {
      for (let index = 1; index <= size.streamingThreads; index++) {
        await startThreadFromSurface(window, { prompt: `WORKLOAD STREAM ${index}` });
      }
      streamGate();
      await expect.poll(() => server.streamedChunkCount()).toBeGreaterThan(0);
    });

    await phase("switch-while-streaming", async () => {
      for (let index = 0; index < size.switches; index++) {
        const rows = window.locator(".session-row__select");
        const total = await rows.count();
        await rows.nth(index % Math.max(1, total)).click();
        await waitForTimelineLayout(window);
        const timeline = window.getByTestId("timeline-pane");
        await timeline.hover();
        await window.mouse.wheel(0, index % 2 === 0 ? -600 : 600);
      }
    });

    await phase("lifecycle-task", async () => {
      const workspaceName = basename(lifecycleWorktree);
      for (let turn = 1; turn <= size.lifecycleTurns; turn++) {
        const prompt = `WORKLOAD LIFECYCLE ${turn}`;
        if (turn === 1) {
          await startThreadFromSurface(window, { prompt, workspaceName });
        } else {
          await window.getByTestId("composer").fill(prompt);
          await window.keyboard.press("Enter");
        }
        await expect(
          window
            .locator(".timeline-item--assistant .message__content")
            .filter({ hasText: `Lifecycle turn ${turn} done` }),
        ).toBeVisible({ timeout: 60_000 });
      }
    });

    await phase("typing", async () => {
      const rows = window.locator(".session-row__select");
      await rows.nth(0).click();
      const composer = window.getByTestId("composer");
      await composer.click();
      await composer.pressSequentially("x".repeat(size.typedCharacters), { delay: 10 });
      await expect(composer).toHaveValue("x".repeat(size.typedCharacters));
    });

    expect(phases.map((entry) => entry.name)).toEqual([
      "startup",
      "open-long-threads",
      "parallel-streaming",
      "switch-while-streaming",
      "lifecycle-task",
      "typing",
    ]);
    const requests = server.requests.length;
    const chunks = server.streamedChunkCount();
    const lifecycleToolSeen = server.requests.some((request) =>
      request.toolNames.includes("set_stage"),
    );
    const sessionsSeen = new Set(server.requests.flatMap((request) => request.sessionId ?? []));
    await rig.close();
    closed = true;

    const recordingDir = join(userDataDir, "lag-probe");
    const recordingName = (await readdir(recordingDir))
      .filter((name) => name.endsWith(".jsonl"))
      .sort()
      .at(-1);
    expect(recordingName).toBeTruthy();
    await copyFile(join(recordingDir, recordingName ?? ""), join(outDir, recordingName ?? ""));
    const { stdout } = await run("git", ["rev-parse", "HEAD"], { cwd: __dirname });
    await writeFile(
      join(outDir, "workload.json"),
      `${JSON.stringify(
        {
          size: sizeName,
          commit: stdout.trim(),
          label: process.env.PI_GUI_LAG_WORKLOAD_LABEL ?? "",
          requests,
          chunks,
          phases,
        },
        null,
        2,
      )}\n`,
    );

    expect(sessionsSeen.size).toBeGreaterThanOrEqual(3);
    expect(lifecycleToolSeen).toBe(true);
    expect(chunks).toBeGreaterThanOrEqual(size.streamingThreads * size.streamChunks);
    const records = (await readFile(join(outDir, recordingName ?? ""), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as LagRecord);
    const summaries = records.flatMap((record) => (record.type === "summary" ? [record] : []));
    expect(summaries.some((summary) => summary.process === "renderer")).toBe(true);
    const mainSections = new Set(
      summaries
        .filter((summary) => summary.process === "main")
        .flatMap((summary) => Object.keys(summary.sections)),
    );
    for (const name of [
      "session-event:assistantDelta",
      "state.push",
      "transcript.push",
      "git.capture",
    ]) {
      expect(mainSections.has(name), name).toBe(true);
    }
  } finally {
    if (!closed) await rig.close().catch(() => undefined);
  }
});
