import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { SessionDriverEvent } from "@pi-gui/session-driver";
import { PiSdkDriver } from "../dist/pi-sdk-driver.js";
import { createAgentSessionRuntimeWithNpmFallback } from "../dist/npm-package-fallback.js";

interface Gate {
  readonly promise: Promise<void>;
  readonly open: () => void;
}

function gate(): Gate {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

const assistant = (text: string) => ({
  role: "assistant" as const,
  content: [{ type: "text" as const, text }],
  api: "openai-completions" as const,
  provider: "fixture",
  model: "fixture",
  usage: {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
  stopReason: "stop" as const,
  timestamp: Date.now(),
});

/** A thread with three answered messages, the extension loaded, and the transcripts it sends. */
async function thread(t: TestContext, extension: string) {
  const root = await mkdtemp(join(tmpdir(), "pi-gui-switch-order-"));
  const agentDir = join(root, "agent");
  const cwd = join(root, "workspace");
  await mkdir(join(agentDir, "extensions"), { recursive: true });
  await mkdir(cwd);
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  });
  await writeFile(join(agentDir, "extensions", "order.js"), extension);
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({ packages: [], cacheWarming: "off" }),
  );
  let runtime!: AgentSessionRuntime;
  const driver = new PiSdkDriver({
    catalogFilePath: join(root, "catalogs.json"),
    createAgentSessionRuntimeImpl: async (options) => {
      runtime = await createAgentSessionRuntimeWithNpmFallback(options);
      return runtime;
    },
  });
  const { ref } = await driver.createSession({
    workspaceId: "order",
    path: cwd,
    displayName: "Order",
  });
  t.after(() => driver.closeSession(ref));
  const manager = runtime.session.sessionManager;
  const answers = ["one", "two", "three"].map((text) => {
    manager.appendMessage({ role: "user", content: text, timestamp: Date.now() });
    return manager.appendMessage(assistant(`answer ${text}`));
  });
  const sent: string[][] = [];
  driver.subscribe(ref, (event: SessionDriverEvent) => {
    if (event.type !== "sessionUpdated" || !event.transcript) return;
    sent.push(event.transcript.flatMap((item) => (item.kind === "message" ? [item.text] : [])));
  });
  // Events reach the listener through a queue, after the call that caused them returns.
  const assertShows = async (expected: readonly string[]) => {
    for (let tries = 0; tries < 500; tries += 1) {
      if (JSON.stringify(sent.at(-1)) === JSON.stringify(expected)) break;
      await delay(10);
    }
    assert.deepEqual(sent.at(-1), expected, "the last transcript sent to the app");
  };
  return { driver, ref, answers, assertShows, runtime: () => runtime };
}

const OVERLAP = `export default function (pi) {
  let command;
  pi.registerCommand("overlap", {
    handler: async (_args, ctx) => {
      command = ctx;
      await ctx.navigateTree(globalThis.overlap.first);
    },
  });
  pi.on("session_before_tree", async ({ preparation }) => {
    if (preparation.targetId === globalThis.overlap.second) await globalThis.overlap.release;
  });
  pi.on("session_tree", ({ newLeafId }) => {
    if (newLeafId === globalThis.overlap.first) {
      globalThis.overlap.switching = command.navigateTree(globalThis.overlap.second);
    }
  });
}`;

await test("a switch that ends after the switch that started it is sent too", async (t) => {
  const { driver, ref, answers, assertShows } = await thread(t, OVERLAP);
  const release = gate();
  const state = {
    first: answers[0]!,
    second: answers[1]!,
    release: release.promise,
    switching: undefined as Promise<unknown> | undefined,
  };
  (globalThis as Record<string, unknown>).overlap = state;

  await driver.sendUserMessage(ref, { text: "/overlap", extensionCommandOnly: true });
  release.open();
  await state.switching;

  await assertShows(["one", "answer one", "two", "answer two"]);
});

const RELOAD = `export default function (pi) {
  pi.registerCommand("back", {
    handler: async (_args, ctx) => {
      globalThis.reload.command.open();
      await globalThis.reload.run.promise;
      await ctx.navigateTree(globalThis.reload.target);
    },
  });
  pi.on("session_before_tree", async () => {
    globalThis.reload.tree.open();
    await globalThis.reload.install.promise;
  });
  pi.on("session_shutdown", async ({ reason }) => {
    if (reason !== "reload") return;
    globalThis.reload.shutdown.open();
    await globalThis.reload.replace.promise;
  });
}`;

await test("a switch during a reload of extensions is sent", async (t) => {
  const { driver, ref, answers, assertShows, runtime } = await thread(t, RELOAD);
  const state = {
    target: answers[0]!,
    command: gate(),
    run: gate(),
    tree: gate(),
    install: gate(),
    shutdown: gate(),
    replace: gate(),
  };
  (globalThis as Record<string, unknown>).reload = state;
  const runner = runtime().session.extensionRunner;

  const switching = driver.sendUserMessage(ref, { text: "/back", extensionCommandOnly: true });
  await state.command.promise;
  const reloading = driver.reloadSession(ref);
  await state.shutdown.promise;
  state.run.open();
  await state.tree.promise;
  state.replace.open();
  await reloading;
  assert.notEqual(runtime().session.extensionRunner, runner, "the reload replaced the runner");
  state.install.open();
  await switching;

  await assertShows(["one", "answer one"]);
});
