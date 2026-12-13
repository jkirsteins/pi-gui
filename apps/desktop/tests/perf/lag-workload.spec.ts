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
  readonly reasoningChunks: number;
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
    reasoningChunks: 1000,
    switches: 20,
    lifecycleTurns: 3,
    typedCharacters: 200,
  },
  smoke: {
    longThreads: 3,
    longThreadMessages: 40,
    streamingThreads: 2,
    streamChunks: 100,
    reasoningChunks: 600,
    switches: 4,
    lifecycleTurns: 1,
    typedCharacters: 20,
  },
};
const CHUNK_INTERVAL_MS = 15;
const WRITE_FILES_ARGS = {
  command:
    "mkdir -p workload-output && for i in 1 2 3 4 5; do echo $i > workload-output/file-$i.txt; done",
};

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

/** Ids of the threads whose model reply is still streaming, read through the window's API. */
async function runningSessions(
  window: Page,
): Promise<{ workspaceId: string; sessionId: string }[]> {
  return window.evaluate(async () => {
    const state = await globalThis.window.piApp!.getState();
    return state.workspaces.flatMap((workspace) =>
      workspace.sessions
        .filter((session) => session.status === "running")
        .map((session) => ({ workspaceId: workspace.id, sessionId: session.id })),
    );
  });
}

/** The sidebar shows five threads per group until "Show more" is pressed. */
async function showAllThreads(window: Page, atLeast: number): Promise<void> {
  const more = window.locator('.thread-history-toggle[aria-expanded="false"]');
  while ((await sidebarRowCount(window)) < atLeast && (await more.count()) > 0) {
    const before = await sidebarRowCount(window);
    await more.first().click();
    await expect.poll(() => sidebarRowCount(window)).toBeGreaterThan(before);
  }
}

interface SavedPart {
  readonly type?: string;
  readonly thinking?: string;
  readonly text?: string;
  readonly name?: string;
  readonly arguments?: unknown;
}

interface SavedSession {
  /** The text of the session's first user message. */
  readonly prompt: string;
  /** The content parts of each assistant message, in order. */
  readonly replies: readonly (readonly SavedPart[])[];
}

/** Every session file pi saved under `sessionsDir`, with its first prompt and its assistant replies. */
async function savedSessions(sessionsDir: string): Promise<SavedSession[]> {
  const files = (await readdir(sessionsDir, { recursive: true })).filter((name) =>
    name.endsWith(".jsonl"),
  );
  const sessions: SavedSession[] = [];
  for (const file of files) {
    let prompt: string | undefined;
    const replies: SavedPart[][] = [];
    for (const line of (await readFile(join(sessionsDir, file), "utf8")).split("\n")) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line) as {
        type?: string;
        message?: { role?: string; content?: SavedPart[] | string };
      };
      if (entry.type !== "message" || !entry.message) continue;
      const { role, content } = entry.message;
      if (role === "user" && prompt === undefined) {
        prompt =
          typeof content === "string"
            ? content
            : (content ?? [])
                .map((part) => (part.type === "text" ? (part.text ?? "") : ""))
                .join("");
      } else if (role === "assistant" && Array.isArray(content)) {
        replies.push(content);
      }
    }
    sessions.push({ prompt: prompt ?? "", replies });
  }
  return sessions;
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
  // The streams stay open after their last chunk until typing is done, so they are active in every phase.
  let finishStreams: () => void = () => undefined;
  const streamsMayFinish = new Promise<void>((resolve) => (finishStreams = resolve));

  const reply = async (request: ScriptedChatRequest) => {
    const { prompt, toolResults } = workloadTurn(request);
    const stream = /WORKLOAD STREAM (\d+)/.exec(prompt);
    if (stream) {
      const toolDone = toolResults > 0;
      if (stream[1] === "1" && !toolDone) {
        return {
          tool: "bash",
          argumentChunkSize: 1,
          args: WRITE_FILES_ARGS,
        };
      }
      await streamsMayStart;
      return {
        reasoning: Array.from({ length: size.reasoningChunks }, (_, index) => `thought${index} `),
        stream: Array.from({ length: size.streamChunks }, (_, index) => `word${index} `),
        intervalMs: CHUNK_INTERVAL_MS,
        finish: streamsMayFinish,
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
    await showAllThreads(started.window, size.longThreads);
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
      await expect
        .poll(async () => (await runningSessions(window)).length, { timeout: 60_000 })
        .toBeGreaterThanOrEqual(size.streamingThreads);
      await expect.poll(() => server.streamedChunkCount()).toBeGreaterThan(0);
    });

    await phase("switch-while-streaming", async () => {
      for (let index = 0; index < size.switches; index++) {
        expect((await runningSessions(window)).length, "a stream is active").toBeGreaterThan(0);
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
        // The lead edits no files; a thread that starts with a role brief is that role (here an
        // implementer, which may edit in build), as every worker thread does.
        const prompt =
          turn === 1
            ? `Role: implementer | Effort: low | Task: Lag workload task\nWORKLOAD LIFECYCLE ${turn}`
            : `WORKLOAD LIFECYCLE ${turn}`;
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
        await expect
          .poll(() =>
            readFile(join(lifecycleWorktree, `notes-${turn}.txt`), "utf8").catch(() => ""),
          )
          .toContain("Lifecycle notes.");
      }
    });

    let typedInto = "";
    await phase("typing", async () => {
      const [target] = (await runningSessions(window)).filter((ref) =>
        ref.workspaceId.endsWith(basename(project)),
      );
      expect(target, "a streaming thread to type into").toBeTruthy();
      const row = window.locator(`[data-session-id="${target!.sessionId}"] .session-row__select`);
      while ((await row.count()) === 0) {
        await window.locator('.thread-history-toggle[aria-expanded="false"]').first().click();
      }
      await row.click();
      await expect
        .poll(() =>
          window.evaluate(
            async () => (await globalThis.window.piApp!.getState()).selectedSessionId,
          ),
        )
        .toBe(target!.sessionId);
      await waitForTimelineLayout(window);
      const composer = window.getByTestId("composer");
      await composer.click();
      await composer.pressSequentially("x".repeat(size.typedCharacters), { delay: 10 });
      await expect(composer).toHaveValue("x".repeat(size.typedCharacters));
      expect(
        (await runningSessions(window)).some((ref) => ref.sessionId === target!.sessionId),
        "the thread was still streaming after typing",
      ).toBe(true);
      typedInto = target!.sessionId;
    });
    expect(typedInto).not.toBe("");
    finishStreams();
    await expect
      .poll(async () => (await runningSessions(window)).length, { timeout: 120_000 })
      .toBe(0);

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
    const reasoningChunks = server.streamedReasoningChunkCount();
    const reasoningText = Array.from(
      { length: size.reasoningChunks },
      (_, index) => `thought${index} `,
    ).join("");
    const toolArgumentChunks = server.streamedToolArgumentChunkCount();
    const lifecycleToolSeen = server.requests.some((request) =>
      request.toolNames.includes("check_gate"),
    );
    const gateAnswered = server.requests.some((request) =>
      request.messages.some(
        (message) => message.role === "tool" && message.content.includes("Gate into"),
      ),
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
    expect(gateAnswered, "the lifecycle tool answered").toBe(true);
    const written = JSON.parse(await readFile(join(outDir, "workload.json"), "utf8")) as {
      size: string;
      commit: string;
      requests: number;
      chunks: number;
      phases: { name: string; start: number; end: number }[];
    };
    expect(written.size).toBe(sizeName);
    expect(written.commit).toBe(stdout.trim());
    expect(written.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(written.requests).toBe(requests);
    expect(written.requests).toBeGreaterThan(0);
    expect(written.chunks).toBe(chunks);
    expect(written.phases.map((entry) => entry.name)).toEqual(phases.map((entry) => entry.name));
    for (const entry of written.phases) expect(entry.end, entry.name).toBeGreaterThan(entry.start);
    expect(chunks).toBeGreaterThanOrEqual(size.streamingThreads * size.streamChunks);
    expect(reasoningChunks).toBeGreaterThanOrEqual(size.streamingThreads * size.reasoningChunks);
    expect(toolArgumentChunks).toBeGreaterThanOrEqual(100);
    const sessions = await savedSessions(join(userDataDir, "agent", "sessions"));
    for (let index = 1; index <= size.streamingThreads; index++) {
      const prompt = `WORKLOAD STREAM ${index}`;
      const streamSessions = sessions.filter((session) => session.prompt === prompt);
      expect(streamSessions, `one saved session for ${prompt}`).toHaveLength(1);
      const replies = streamSessions[0]!.replies;
      const withReasoning = replies.filter((reply) =>
        reply.some((part) => part.type === "thinking" && part.thinking === reasoningText),
      );
      expect(
        withReasoning,
        `${prompt}: replies with all reasoning chunks as thinking`,
      ).toHaveLength(1);
      expect(
        withReasoning[0]!.some((part) => part.type === "text"),
        `${prompt}: the reply with the reasoning is the text reply`,
      ).toBe(true);
      if (index === 1) {
        expect(
          replies.some((reply) =>
            reply.some(
              (part) =>
                part.type === "toolCall" &&
                part.name === "bash" &&
                JSON.stringify(part.arguments) === JSON.stringify(WRITE_FILES_ARGS),
            ),
          ),
          `${prompt}: the saved file-writing tool call has the streamed arguments`,
        ).toBe(true);
      }
    }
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
      "session-event:sessionUpdated",
      "state.push",
      "transcript.push",
      "git.capture",
    ]) {
      expect(mainSections.has(name), name).toBe(true);
    }
    const mainCalls = (name: string) =>
      summaries
        .filter((summary) => summary.process === "main")
        .reduce((total, summary) => total + (summary.sections[name]?.calls ?? 0), 0);
    const sessionUpdated = mainCalls("session-event:sessionUpdated");
    const assistantDelta = mainCalls("session-event:assistantDelta");
    const deltaChunks = reasoningChunks + toolArgumentChunks;
    expect(
      (sessionUpdated - assistantDelta) / deltaChunks,
      `sessionUpdated ${sessionUpdated}, assistantDelta ${assistantDelta}, chunks ${deltaChunks} (reasoning ${reasoningChunks}, tool arguments ${toolArgumentChunks})`,
    ).toBeLessThanOrEqual(0.2);
  } finally {
    if (!closed) await rig.close().catch(() => undefined);
  }
});
