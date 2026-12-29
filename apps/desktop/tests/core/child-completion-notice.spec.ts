import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SessionRef } from "@pi-gui/session-driver";
import type { ChildThreadLink } from "../../contracts/desktop-state";
import { formatThreadMessage, parseThreadMessage } from "../../contracts/thread-message";
import {
  createNamedThread,
  fireDueScheduledTasks,
  getDesktopState,
  getSelectedTranscript,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  runOrchestrationRuntimeTool,
  seedAgentDir,
  waitForTimelineLayout,
  writeProjectExtension,
  type DesktopHarness,
} from "../helpers/electron-app";
import { answerCard } from "../helpers/question-cards";
import { blockingCommand } from "../helpers/stop-work-rig";
import { startHangingOpenAiServer } from "../helpers/hanging-openai-server";
import {
  startScriptedOpenAiServer,
  type ScriptedChatRequest,
  type ScriptedReply,
} from "../helpers/scripted-openai-server";

// The script cannot use cross-env: it strips the apostrophe from --grep "...the parent's draft...".
process.env.PI_APP_TEST_LANE ??= "core";
process.env.PI_APP_REAL_AUTH ??= "0";
process.env.PI_APP_TEST_MODE ??= "background";

const NOTICE = "[Worker run ended]";
const CHILD = "CHILD:";

const bodyOf = (text: string) => parseThreadMessage(text)?.body ?? text;

type Reply = ScriptedReply | Promise<ScriptedReply>;

function userMessages(request: ScriptedChatRequest): string[] {
  return request.messages.filter((message) => message.role === "user").map((m) => m.content);
}
const firstUser = (request: ScriptedChatRequest) => userMessages(request)[0] ?? "";
const lastUser = (request: ScriptedChatRequest) => userMessages(request).at(-1) ?? "";
const endsWithToolResult = (request: ScriptedChatRequest) =>
  request.messages.at(-1)?.role === "tool";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const startsWithChild = (request: ScriptedChatRequest) =>
  firstUser(request)
    .replace(/^Role:[^\n]*\n/, "")
    .startsWith(CHILD);

/** Child requests carry a brief that starts with CHILD:; everything else is the parent. */
async function startModelServer(handlers: {
  readonly child: (request: ScriptedChatRequest) => Reply;
  readonly parent?: (request: ScriptedChatRequest) => Reply | undefined;
}) {
  return startScriptedOpenAiServer((request) => {
    if (!request.toolNames.includes("send_message_to_thread")) return { text: "Thread title" };
    if (startsWithChild(request)) return handlers.child(request);
    const scripted = handlers.parent?.(request);
    if (scripted) return scripted;
    return { text: bodyOf(lastUser(request)).startsWith(NOTICE) ? "Noted." : "ok" };
  });
}

interface Rig {
  harness: DesktopHarness;
  window: Page;
  parent: SessionRef;
  relaunch(): Promise<void>;
  close(): Promise<void>;
}

const PICK_DB_EXTENSION = String.raw`
export default function pickDb(pi) {
  pi.registerTool({
    name: "pick_db",
    label: "Pick database",
    description: "Ask which database to use",
    parameters: { type: "object", properties: {} },
    async execute(_id, _params, signal, _onUpdate, ctx) {
      const choice = await ctx.ui.select("Which database?", ["Postgres", "SQLite"], { signal });
      return {
        content: [{ type: "text", text: choice ? "picked " + choice : "The user closed the question." }],
        details: {},
      };
    },
  });
}
`;

async function startRig(
  modelServer: { readonly baseUrl: string },
  options: { readonly pickDbTool?: boolean } = {},
): Promise<Rig> {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspacePath = await makeWorkspace("child-completion-notice");
  await seedAgentDir(agentDir, {
    withOpenAiAuth: false,
    withDefaultModel: false,
    enabledModels: ["scripted-test/scripted"],
  });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: "scripted-test",
      defaultModel: "scripted",
      enabledModels: ["scripted-test/scripted"],
    }),
  );
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: {
        "scripted-test": {
          baseUrl: modelServer.baseUrl,
          api: "openai-completions",
          apiKey: "unused",
          models: [{ id: "scripted" }],
        },
      },
    }),
  );
  if (options.pickDbTool)
    await writeProjectExtension(workspacePath, "pick-db.ts", PICK_DB_EXTENSION);
  const launch = () =>
    launchDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspacePath],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const harness = await launch();
  const window = await harness.firstWindow();
  await createNamedThread(window, "Parent thread");
  const state = await getDesktopState(window);
  const parent = { workspaceId: state.selectedWorkspaceId!, sessionId: state.selectedSessionId! };
  const rig: Rig = {
    harness,
    window,
    parent,
    async relaunch() {
      await rig.harness.close();
      rig.harness = await launch();
      rig.window = await rig.harness.firstWindow();
    },
    close: () => rig.harness.close(),
  };
  return rig;
}

function createChild(rig: Rig, prompt: string, toolCallId = "create-child-call") {
  return runOrchestrationRuntimeTool(rig.harness, {
    toolName: "create_child_thread",
    toolCallId,
    sessionRef: rig.parent,
    params: { prompt },
  });
}

function messageChild(rig: Rig, child: ChildThreadLink, message: string) {
  return runOrchestrationRuntimeTool(rig.harness, {
    toolName: "send_message_to_thread",
    sessionRef: rig.parent,
    params: { thread_id: child.id, message },
  });
}

async function theChild(rig: Rig): Promise<ChildThreadLink> {
  const state = await getDesktopState(rig.window);
  const child = state.childThreadLinks[0];
  if (!child) throw new Error("Expected a child thread");
  return child;
}

async function select(rig: Rig, ref: SessionRef): Promise<void> {
  await rig.window.evaluate(async (target) => {
    await globalThis.window.piApp?.selectSession(target);
  }, ref);
}

const childRef = (child: ChildThreadLink): SessionRef => ({
  workspaceId: child.childWorkspaceId,
  sessionId: child.childSessionId,
});

async function parentTranscript(rig: Rig) {
  await select(rig, rig.parent);
  const record = await getSelectedTranscript(rig.window);
  return record?.transcript ?? [];
}

async function notices(rig: Rig): Promise<string[]> {
  return (await parentTranscript(rig)).flatMap((item) =>
    item.kind === "custom" && item.threadMessage?.kind === "run-ended" ? [item.text] : [],
  );
}

async function parentText(rig: Rig): Promise<string> {
  return (await parentTranscript(rig))
    .flatMap((item) => (item.kind === "message" || item.kind === "custom" ? [item.text] : []))
    .join("\n");
}

async function childStatus(rig: Rig, child: ChildThreadLink): Promise<string | undefined> {
  const state = await getDesktopState(rig.window);
  return state.workspaces
    .flatMap((workspace) => workspace.sessions)
    .find((session) => session.id === child.childSessionId)?.status;
}

async function expectOneNoticeWith(rig: Rig, ...fragments: string[]): Promise<string> {
  await expect.poll(() => notices(rig).then((found) => found.length), { timeout: 15_000 }).toBe(1);
  const [text] = await notices(rig);
  for (const fragment of fragments) expect(text).toContain(fragment);
  // Give a second notice time to show up before calling it exactly one.
  await rig.window.waitForTimeout(2_000);
  expect(await notices(rig)).toHaveLength(1);
  return text!;
}

test("an idle parent is told when its worker finishes without reporting", async () => {
  test.setTimeout(90_000);
  const ask = "Delegate the survey 7Q to a worker.";
  const brief = `${CHILD} survey 7Q`;
  const childMayReply = deferred();
  const server = await startModelServer({
    child: async () => {
      await childMayReply.promise;
      return { text: "Child final reply 7Q" };
    },
    parent: (request) => {
      if (firstUser(request) !== ask) return undefined;
      if (endsWithToolResult(request)) return { text: "Delegated." };
      if (lastUser(request) === ask) {
        return { tool: "create_child_thread", args: { prompt: brief } };
      }
      return undefined;
    },
  });
  const rig = await startRig(server);
  try {
    await rig.window.getByTestId("composer").fill(ask);
    await rig.window.getByTestId("composer").press("Enter");
    await expect.poll(() => parentText(rig), { timeout: 30_000 }).toContain("Delegated.");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).childThreadLinks.length)
      .toBe(1);
    // The parent's own turn has ended; only now may the worker finish.
    await expect
      .poll(async () => {
        const state = await getDesktopState(rig.window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === rig.parent.sessionId)?.status;
      })
      .toBe("idle");
    const child = await theChild(rig);
    childMayReply.resolve();

    const text = await expectOneNoticeWith(
      rig,
      child.title,
      child.id,
      "Status: completed",
      "Child final reply 7Q",
    );
    await expect
      .poll(() =>
        server.requests.some((request) => firstUser(request) === ask && lastUser(request) === text),
      )
      .toBe(true);
  } finally {
    childMayReply.resolve();
    await rig.close();
    await server.close();
  }
});

test("a follow-up run the parent started gets its own notice", async () => {
  test.setTimeout(90_000);
  const server = await startModelServer({
    child: (request) =>
      lastUser(request).includes("Round two") ? { text: "Second reply 3K" } : { text: "First 3K" },
  });
  const rig = await startRig(server);
  try {
    await createChild(rig, `Role: implementer | Task: t\n${CHILD} follow-up 3K`);
    await expectOneNoticeWith(rig, "First 3K");
    const child = await theChild(rig);
    await messageChild(rig, child, "Round two, please.");
    await expect
      .poll(() => notices(rig).then((found) => found.length), { timeout: 15_000 })
      .toBe(2);
    await rig.window.waitForTimeout(2_000);
    const found = await notices(rig);
    expect(found).toHaveLength(2);
    expect(found[1]).toContain("Second reply 3K");
  } finally {
    await rig.close();
    await server.close();
  }
});

test("a run the user started in the worker sends no notice", async () => {
  test.setTimeout(90_000);
  const server = await startModelServer({
    child: (request) =>
      lastUser(request).includes("User asks 4T")
        ? { text: "User run done 4T" }
        : { text: "First 4T" },
  });
  const rig = await startRig(server);
  try {
    await createChild(rig, `${CHILD} user run 4T`);
    await expectOneNoticeWith(rig, "First 4T");
    await expect.poll(() => parentText(rig)).toContain("Noted.");
    const child = await theChild(rig);
    await select(rig, childRef(child));
    await rig.window.getByTestId("composer").fill("User asks 4T");
    await rig.window.getByTestId("composer").press("Enter");
    await expect(rig.window.getByTestId("transcript")).toContainText("User run done 4T", {
      timeout: 30_000,
    });
    await expect.poll(() => childStatus(rig, child)).toBe("idle");
    await rig.window.waitForTimeout(5_000);
    expect(await notices(rig)).toHaveLength(1);
  } finally {
    await rig.close();
    await server.close();
  }
});

test("a scheduled run in the worker sends no notice", async () => {
  test.setTimeout(90_000);
  const server = await startModelServer({
    child: (request) =>
      lastUser(request).includes("Scheduled wake 8V")
        ? { text: "Scheduled run done 8V" }
        : { text: "First 8V" },
  });
  const rig = await startRig(server);
  try {
    await createChild(rig, `Role: implementer | Task: t\n${CHILD} scheduled run 8V`);
    await expectOneNoticeWith(rig, "First 8V");
    await expect.poll(() => parentText(rig)).toContain("Noted.");
    const child = await theChild(rig);
    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.createScheduledTask({
        title: "Wake the worker",
        instruction: "Scheduled wake 8V",
        schedule: { kind: "interval", everyMs: 60_000 },
        target: { kind: "existing-thread", ...target },
      });
    }, childRef(child));
    await expect
      .poll(async () => (await getDesktopState(rig.window)).scheduledTasks.length)
      .toBe(1);
    await fireDueScheduledTasks(rig.harness, new Date(Date.now() + 10 * 60_000).toISOString());
    await expect
      .poll(() =>
        server.requests.some(
          (request) => startsWithChild(request) && lastUser(request).includes("Scheduled wake 8V"),
        ),
      )
      .toBe(true);
    await expect.poll(() => childStatus(rig, child)).toBe("idle");
    await rig.window.waitForTimeout(5_000);
    expect(await notices(rig)).toHaveLength(1);
  } finally {
    await rig.close();
    await server.close();
  }
});

test("a worker that reports gets no extra notice", async () => {
  test.setTimeout(90_000);
  let parentSessionId = "";
  const server = await startModelServer({
    child: (request) =>
      endsWithToolResult(request)
        ? { text: "Reported, finishing." }
        : {
            tool: "send_message_to_thread",
            args: { thread_id: parentSessionId, message: "Report 5M" },
          },
  });
  const rig = await startRig(server);
  parentSessionId = rig.parent.sessionId;
  try {
    await createChild(rig, `${CHILD} report 5M`);
    const child = await theChild(rig);
    await expect.poll(() => parentText(rig), { timeout: 30_000 }).toContain("Report 5M");
    await expect.poll(() => childStatus(rig, child), { timeout: 30_000 }).toBe("idle");
    await expect
      .poll(() =>
        server.requests.some((request) => startsWithChild(request) && endsWithToolResult(request)),
      )
      .toBe(true);
    await rig.window.waitForTimeout(5_000);
    expect(await notices(rig)).toHaveLength(0);
    expect(await parentText(rig)).toContain("Report 5M");
  } finally {
    await rig.close();
    await server.close();
  }
});

test("a follow-up sent in answer to the worker's report gets a notice", async () => {
  test.setTimeout(90_000);
  let parentSessionId = "";
  const childKnown = deferred();
  let childThreadId = "";
  const server = await startModelServer({
    child: (request) => {
      if (lastUser(request).includes("Fix F2 please")) return { text: "Fixed F2 reply" };
      return endsWithToolResult(request)
        ? { text: "Reported, finishing." }
        : {
            tool: "send_message_to_thread",
            args: { thread_id: parentSessionId, message: "Report R1" },
          };
    },
    parent: async (request) => {
      if (bodyOf(firstUser(request)) !== "Report R1") return undefined;
      if (endsWithToolResult(request)) return { text: "Asked for the fix." };
      if (bodyOf(lastUser(request)) !== "Report R1") return undefined;
      await childKnown.promise;
      return {
        tool: "send_message_to_thread",
        args: { thread_id: childThreadId, message: "Fix F2 please" },
      };
    },
  });
  const rig = await startRig(server);
  parentSessionId = rig.parent.sessionId;
  try {
    await createChild(rig, `${CHILD} answer the report R1`);
    const child = await theChild(rig);
    childThreadId = child.id;
    childKnown.resolve();
    await expectOneNoticeWith(rig, "Fixed F2 reply", "Status: completed");
  } finally {
    childKnown.resolve();
    await rig.close();
    await server.close();
  }
});

test("a failed worker run is reported as failed", async () => {
  test.setTimeout(90_000);
  const created = deferred();
  const server = await startModelServer({
    child: async (request) => {
      if (!endsWithToolResult(request)) return { tool: "list_threads", args: {} };
      await created.promise;
      return { status: 400, error: "Scripted failure 6F" };
    },
  });
  const rig = await startRig(server);
  try {
    const result = await createChild(rig, `${CHILD} failure 6F`);
    expect(result.details?.error).toBeUndefined();
    created.resolve();
    await expectOneNoticeWith(rig, "Status: failed");
  } finally {
    created.resolve();
    await rig.close();
    await server.close();
  }
});

test("a stopped worker run is reported as stopped", async () => {
  test.setTimeout(90_000);
  const server = await startHangingOpenAiServer();
  const rig = await startRig(server);
  try {
    await createChild(rig, `${CHILD} stop 1S`);
    await expect.poll(() => server.pendingRequestCount()).toBeGreaterThan(0);
    const child = await theChild(rig);
    await rig.window.evaluate(async (childThreadId) => {
      await globalThis.window.piApp?.setChildSupervisionLoop({ childThreadId, gate: "stop" });
    }, child.id);
    await expectOneNoticeWith(rig, "Status: stopped");
  } finally {
    await rig.close();
    await server.close();
  }
});

test("a worker reply cut off at the token limit is reported as incomplete", async () => {
  test.setTimeout(90_000);
  const server = await startModelServer({
    child: (request) =>
      endsWithToolResult(request)
        ? { text: "Cut off 2W", finishReason: "length" }
        : { tool: "list_threads", args: {} },
  });
  const rig = await startRig(server);
  try {
    await createChild(rig, `${CHILD} cut off 2W`);
    await expectOneNoticeWith(rig, "Status: incomplete", "Cut off 2W");
  } finally {
    await rig.close();
    await server.close();
  }
});

test("a busy parent gets the notice after its current turn", async () => {
  test.setTimeout(90_000);
  const ask = "Delegate the busy job 9B.";
  const brief = `${CHILD} busy job 9B`;
  const parentMayReply = deferred();
  const server = await startModelServer({
    child: () => ({ text: "Child done 9B" }),
    parent: async (request) => {
      if (firstUser(request) !== ask) return undefined;
      if (lastUser(request) === ask && !endsWithToolResult(request)) {
        return { tool: "create_child_thread", args: { prompt: brief } };
      }
      if (endsWithToolResult(request) && lastUser(request) === ask) {
        await parentMayReply.promise;
        return { text: "Parent delayed reply 9B" };
      }
      return undefined;
    },
  });
  const rig = await startRig(server);
  try {
    await rig.window.getByTestId("composer").fill(ask);
    await rig.window.getByTestId("composer").press("Enter");
    // The parent is still waiting on its delayed reply while the worker ends.
    await expect
      .poll(
        () =>
          server.requests.filter(
            (request) => firstUser(request) === ask && endsWithToolResult(request),
          ).length,
      )
      .toBe(1);
    await expect
      .poll(async () => (await getDesktopState(rig.window)).childThreadLinks.length)
      .toBe(1);
    const child = await theChild(rig);
    await expect.poll(() => childStatus(rig, child), { timeout: 30_000 }).toBe("idle");
    await rig.window.waitForTimeout(1_000);
    expect(await notices(rig)).toHaveLength(0);
    parentMayReply.resolve();

    const text = await expectOneNoticeWith(rig, "Child done 9B", "Status: completed");
    const transcript = await parentText(rig);
    expect(transcript.indexOf("Parent delayed reply 9B")).toBeGreaterThanOrEqual(0);
    expect(transcript.indexOf("Parent delayed reply 9B")).toBeLessThan(transcript.indexOf(NOTICE));
    await expect
      .poll(() =>
        server.requests.some((request) => firstUser(request) === ask && lastUser(request) === text),
      )
      .toBe(true);
  } finally {
    parentMayReply.resolve();
    await rig.close();
    await server.close();
  }
});

test("a busy parent gets the notice before its next model call", async () => {
  test.setTimeout(90_000);
  const gateDir = await mkdtemp(join(tmpdir(), "notice-steer-gate-"));
  const ask = "Delegate the steered job 9S.";
  const brief = `${CHILD} steered job 9S`;
  const server = await startModelServer({
    child: () => ({ text: "Child done 9S" }),
    parent: (request) => {
      if (firstUser(request) !== ask) return undefined;
      if (lastUser(request) !== ask) return { text: "Noted." };
      const tools = request.messages.filter((m) => m.role === "tool").length;
      if (tools === 0) return { tool: "create_child_thread", args: { prompt: brief } };
      if (tools === 1) return { tool: "bash", args: { command: blockingCommand(gateDir) } };
      return { text: "Parent finished 9S" };
    },
  });
  const rig = await startRig(server);
  try {
    await rig.window.getByTestId("composer").fill(ask);
    await rig.window.getByTestId("composer").press("Enter");
    await expect
      .poll(
        () =>
          stat(join(gateDir, "started")).then(
            () => true,
            () => false,
          ),
        {
          timeout: 30_000,
        },
      )
      .toBe(true);
    const child = await theChild(rig);
    await expect.poll(() => childStatus(rig, child), { timeout: 30_000 }).toBe("idle");
    await rig.window.waitForTimeout(1_000);
    await writeFile(join(gateDir, "release"), "");

    const text = await expectOneNoticeWith(rig, "Child done 9S", "Status: completed");
    const afterBash = server.requests.find(
      (request) =>
        firstUser(request) === ask &&
        request.messages.some((m) => m.role === "tool" && m.content.includes("released")),
    );
    expect(afterBash).toBeDefined();
    const lastTool = afterBash!.messages.map((m) => m.role).lastIndexOf("tool");
    expect(
      afterBash!.messages.slice(lastTool + 1).some((m) => m.role === "user" && m.content === text),
    ).toBe(true);
  } finally {
    await writeFile(join(gateDir, "release"), "");
    await rig.close();
    await server.close();
  }
});

test("the notice leaves the parent's draft alone", async () => {
  test.setTimeout(90_000);
  const childMayReply = deferred();
  const server = await startModelServer({
    child: async () => {
      await childMayReply.promise;
      return { text: "Child done 9P" };
    },
  });
  const rig = await startRig(server);
  try {
    await createChild(rig, `${CHILD} draft 9P`);
    const draft = "Half typed draft 9P";
    await rig.window.getByTestId("composer").fill(draft);
    await expect.poll(async () => (await getDesktopState(rig.window)).composerDraft).toBe(draft);
    childMayReply.resolve();
    await expect(rig.window.getByTestId("thread-message-preview")).toHaveText(/^Run ended:/, {
      timeout: 30_000,
    });
    await expect(rig.window.getByTestId("composer")).toHaveValue(draft);
    expect((await getDesktopState(rig.window)).composerDraft).toBe(draft);
  } finally {
    childMayReply.resolve();
    await rig.close();
    await server.close();
  }
});

test("an archived parent gets no notice", async () => {
  test.setTimeout(90_000);
  const childMayReply = deferred();
  const server = await startModelServer({
    child: async () => {
      await childMayReply.promise;
      return { text: "Child done 4A" };
    },
  });
  const rig = await startRig(server);
  try {
    await createChild(rig, `${CHILD} archived parent 4A`);
    const child = await theChild(rig);
    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.archiveSession(target);
    }, rig.parent);
    const archivedAt = () =>
      getDesktopState(rig.window).then(
        (state) =>
          state.workspaces
            .flatMap((workspace) => workspace.sessions)
            .find((session) => session.id === rig.parent.sessionId)?.archivedAt,
      );
    expect(await archivedAt()).toBeTruthy();
    childMayReply.resolve();
    await expect.poll(() => childStatus(rig, child), { timeout: 30_000 }).toBe("idle");
    await rig.window.waitForTimeout(5_000);
    expect(await archivedAt()).toBeTruthy();
    expect(
      server.requests.some((request) =>
        userMessages(request).some((m) => bodyOf(m).startsWith(NOTICE)),
      ),
    ).toBe(false);
    await rig.window.evaluate(async (target) => {
      await globalThis.window.piApp?.unarchiveSession(target);
    }, rig.parent);
    expect(await notices(rig)).toHaveLength(0);
  } finally {
    childMayReply.resolve();
    await rig.close();
    await server.close();
  }
});

test("a notice is not sent again after a restart", async () => {
  test.setTimeout(120_000);
  const server = await startModelServer({ child: () => ({ text: "Child done 6R" }) });
  const rig = await startRig(server);
  try {
    await createChild(rig, `${CHILD} restart 6R`);
    await expectOneNoticeWith(rig, "Child done 6R");
    await expect.poll(() => parentText(rig)).toContain("Noted.");
    await rig.relaunch();
    await rig.window.waitForTimeout(5_000);
    expect(await notices(rig)).toHaveLength(1);
  } finally {
    await rig.close();
    await server.close();
  }
});

test("worker runs cut off by quitting are reported once, when they end after restart", async () => {
  test.setTimeout(180_000);
  const NOTE = "Resumed after pi-gui stopped: the current step was cut off before it finished.";
  const cMayReply = deferred();
  let cRequests = 0;
  const seen: { brief: string; request: ScriptedChatRequest }[] = [];
  const server = await startModelServer({
    child: (request) => {
      const brief = firstUser(request);
      seen.push({ brief, request });
      if (brief.includes("quit C 7X")) {
        cRequests += 1;
        if (cRequests === 1) return { hang: true };
        return cMayReply.promise.then(() => ({ text: "Back 7X" }));
      }
      if (endsWithToolResult(request)) return { text: "D done 4Q" };
      return { tool: "pick_db", args: {} };
    },
  });
  const rig = await startRig(server, { pickDbTool: true });
  const forBrief = (part: string) => seen.filter((entry) => entry.brief.includes(part));
  try {
    await createChild(rig, `${CHILD} quit C 7X`, "create-child-c");
    await createChild(rig, `${CHILD} quit D 4Q`, "create-child-d");
    await expect.poll(() => forBrief("quit C 7X").length).toBe(1);
    await expect.poll(() => forBrief("quit D 4Q").length).toBe(1);
    await expect
      .poll(async () => (await getDesktopState(rig.window)).childThreadLinks.length)
      .toBe(2);
    const childOf = async (part: string) =>
      (await getDesktopState(rig.window)).childThreadLinks.find((link) =>
        link.title.includes(part),
      );
    await rig.relaunch();

    await expect.poll(() => forBrief("quit C 7X").length).toBe(2);
    const cNew = forBrief("quit C 7X")[1]!.request;
    const cText = cNew.messages.map((message) => message.content).join("\n");
    expect(cText.split(NOTE).length - 1).toBe(1);
    await rig.window.waitForTimeout(3_000);
    expect(forBrief("quit D 4Q")).toHaveLength(1);
    expect(await notices(rig)).toHaveLength(0);
    const d = await childOf("quit D 4Q");
    await select(rig, childRef(d!));
    await expect(rig.window.getByRole("region", { name: "Which database?" })).toBeVisible();

    cMayReply.resolve();
    await expect
      .poll(() => notices(rig).then((found) => found.length), { timeout: 30_000 })
      .toBe(1);
    const [cNotice] = await notices(rig);
    expect(cNotice).toContain("Status: completed");
    expect(cNotice).toContain("Back 7X");

    await select(rig, childRef(d!));
    await answerCard(
      rig.window,
      "Postgres",
      undefined,
      rig.window.getByRole("region", { name: "Which database?" }),
    );
    await expect
      .poll(() => notices(rig).then((found) => found.length), { timeout: 45_000 })
      .toBe(2);
    const found = await notices(rig);
    const dNotice = found.find((text) => text.includes("D done 4Q"));
    expect(dNotice).toBeDefined();
    expect(dNotice).toContain("Status: completed");
    await rig.window.waitForTimeout(2_000);
    expect(await notices(rig)).toHaveLength(2);
  } finally {
    cMayReply.resolve();
    await rig.close();
    await server.close();
  }
});

test("the notice starts with the worker's origin header", async () => {
  test.setTimeout(90_000);
  const ask = "Delegate the header job 6H.";
  const brief = `${CHILD} header 6H`;
  const childMayReply = deferred();
  const server = await startModelServer({
    child: async () => {
      await childMayReply.promise;
      return { text: "Header reply 6H" };
    },
    parent: (request) => {
      if (firstUser(request) !== ask) return undefined;
      if (endsWithToolResult(request)) return { text: "Delegated." };
      if (lastUser(request) === ask) {
        return { tool: "create_child_thread", args: { prompt: brief } };
      }
      return undefined;
    },
  });
  const rig = await startRig(server);
  try {
    await rig.window.getByTestId("composer").fill(ask);
    await rig.window.getByTestId("composer").press("Enter");
    await expect.poll(() => parentText(rig), { timeout: 30_000 }).toContain("Delegated.");
    await expect
      .poll(async () => (await getDesktopState(rig.window)).childThreadLinks.length)
      .toBe(1);
    await expect
      .poll(async () => {
        const state = await getDesktopState(rig.window);
        return state.workspaces
          .flatMap((workspace) => workspace.sessions)
          .find((session) => session.id === rig.parent.sessionId)?.status;
      })
      .toBe("idle");
    const child = await theChild(rig);
    childMayReply.resolve();

    const text = await expectOneNoticeWith(rig, "Header reply 6H");
    const state = await getDesktopState(rig.window);
    const childWorkspace = state.workspaces.find((w) => w.id === child.childWorkspaceId)!;
    const project = state.workspaces.find(
      (w) => w.id === (childWorkspace.rootWorkspaceId ?? childWorkspace.id),
    )!;
    const header = formatThreadMessage(
      {
        project: project.name,
        threadId: `${child.childWorkspaceId}:${child.childSessionId}`,
        title: child.title,
      },
      "",
    );
    expect(text.startsWith(`${header}${NOTICE}`)).toBe(true);
    await expect
      .poll(() =>
        server.requests.some((request) => firstUser(request) === ask && lastUser(request) === text),
      )
      .toBe(true);

    await select(rig, rig.parent);
    await waitForTimelineLayout(rig.window);
    await expect(
      rig.window.getByTestId("transcript").getByTestId("thread-message-preview"),
    ).toHaveText("Run ended: completed");
  } finally {
    childMayReply.resolve();
    await rig.close();
    await server.close();
  }
});
