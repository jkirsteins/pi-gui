import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  mkdtempSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import lifecycle, { createLifecycle } from "../../extensions/lifecycle.ts";
import type { Exec } from "../../src/exec.ts";
import { markFreeform } from "../../src/freeform.ts";
import { fileURLToPath } from "node:url";
import type { DecisionType } from "../../src/decisions.ts";
import { readState, writeState, type TaskState } from "../../src/state.ts";
import { splitChecks } from "./scenario-checks.ts";
import { writeWorkers } from "../../src/workers.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;
type ToolResult = { content: { text: string }[]; details?: { error?: string } };
type Tool = { execute: (...args: unknown[]) => Promise<ToolResult> };

export interface Options {
  /** Runs every command the plugin runs, in place of the real one. */
  exec?: Exec;
  state?: TaskState;
  /** Session entries after the role entry. */
  entries?: unknown[];
  /** The model registry knows every model but has no credential. */
  noAuth?: boolean;
  /** The role saved in the session: lead by default; "none" saves nothing. */
  role?: "lead" | "designer" | "implementer" | "none";
  hasUI?: boolean;
  confirm?: (title: string, message: string) => boolean;
  gate?: (prompt: string) => string;
  /** The model call of an independent check never answers; it settles only when its signal aborts. */
  gateHang?: boolean;
  designer?: boolean;
  /** The branch has a commit pushed to a local remote, and a fake `gh` reports an open draft pull request. */
  pushed?: boolean;
  /** With `pushed`, the fake `gh` reports a pull request that is marked ready instead of a draft. */
  ready?: boolean;
  /** Files written into the worktree, by relative path. */
  files?: Record<string, string>;
  /** Flag values returned by `getFlag`. */
  flags?: Record<string, unknown>;
  /** Adds the task worktree to this repository, instead of making a new one. */
  repository?: string;
  /** Marks the task worktree Freeform. */
  freeform?: boolean;
  /** Runs the thread in the primary checkout instead of the task worktree. */
  inPrimary?: boolean;
  /** Picks the answer of a `select` card; the first option by default. */
  select?: (title: string, options: string[]) => string | undefined;
  /** Seeds the session name; without it the session has no name. */
  sessionName?: string;
  /** The host's answer to `pi-gui:decision-policy`; no host answers when it is missing. */
  decisions?: {
    all?: "ask" | "lead";
    values?: Partial<Record<DecisionType, "ask" | "lead">>;
    workflowThread?: boolean;
    /** The app's queue of the thread holds a message. */
    queued?: boolean;
  };
  /** The state the fake `gh` reports for the pull request; OPEN by default. */
  ghState?: "OPEN" | "MERGED";
  /** Runs while a card is open, before `select` returns. */
  onSelect?: (title: string, options: string[]) => Promise<void> | void;
}

/** The task state without the time fields, which differ on every run. */
export function withoutTimes(state: TaskState | undefined): TaskState | undefined {
  if (!state) return state;
  const { stageEnteredAt: _entered, gateTries: _tries, ...rest } = state;
  return rest;
}

export const PASS = '{"pass":true,"failures":[]}';

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });

/** A task worktree of a repository with OpenSpec, a fake `pi`, and a fake `openspec` on PATH. */
export function harness(options: Options = {}) {
  const main = options.repository ?? realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-kind-")));
  const root = `${main}-wt${options.repository ? "2" : ""}`;
  if (!options.repository) {
    git(main, "init", "-q", "-b", "main");
    mkdirSync(join(main, "openspec", "changes"), { recursive: true });
    writeFileSync(join(main, "openspec", "config.yaml"), "schema: spec-driven\n");
    writeFileSync(join(main, "README.md"), "x\n");
    git(main, "add", ".");
    git(main, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "i");
  }
  git(main, "worktree", "add", "-q", root, "-b", options.repository ? "pi/kind2" : "pi/kind");
  if (options.freeform) markFreeform(root);
  if (options.pushed) {
    const remote = `${main}-origin`;
    git(main, "init", "-q", "--bare", remote);
    git(main, "remote", "add", "origin", remote);
    git(main, "push", "-q", "origin", "main");
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src", "a.ts"), "export const a = 1;\n");
    git(root, "add", ".");
    git(root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "a");
    git(root, "push", "-q", "-u", "origin", "pi/kind");
  }
  if (options.state) writeState(root, options.state);
  if (options.designer)
    writeWorkers(root, {
      designer: {
        sessionId: "designer-session",
        threadId: "t1",
        createdAt: "2026-01-01T00:00:00Z",
      },
    });
  const write = (rel: string, text: string) => {
    const spec = /^(openspec\/changes\/[^/]+)\/specs\/([^/]+)\/spec\.md$/.exec(rel);
    if (spec && text.includes("Verified by")) {
      const split = splitChecks({ [spec[2]!]: text });
      text = split.specs[spec[2]!]!;
      const tasks = join(root, spec[1]!, "tasks.md");
      const old = existsSync(tasks) ? readFileSync(tasks, "utf8") : "";
      mkdirSync(dirname(tasks), { recursive: true });
      const others = old.includes("## Scenario checks")
        ? old.replace(new RegExp(`\\n### ${spec[2]}\\n[\\s\\S]*?(?=\\n### |$)`), "")
        : "";
      writeFileSync(
        tasks,
        others
          ? `${others.trimEnd()}\n${split.tasks.replace("## Scenario checks\n", "")}`
          : split.tasks,
      );
    }
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  if (options.state?.change)
    write(`openspec/changes/${options.state.change}/design.md`, "## Review bar\n\nLogic only.\n");
  for (const [rel, text] of Object.entries(options.files ?? {})) write(rel, text);

  const bin = realpathSync(mkdtempSync(join(tmpdir(), "lifecycle-openspec-")));
  const openspecLog = join(bin, "openspec.log");
  writeFileSync(join(bin, "openspec"), `#!/bin/sh\necho "$@" >> "${openspecLog}"\nexit 0\n`);
  chmodSync(join(bin, "openspec"), 0o755);
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh\necho '{"number":7,"state":"${options.ghState ?? "OPEN"}","isDraft":${options.ready ? "false" : "true"},"url":"u"}'\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, Tool>();
  const messages: unknown[] = [];
  const taskStates: { content: string; display: unknown; deliverAs: unknown }[] = [];
  const sessionMessages: unknown[] = [];
  const flags: Record<string, unknown> = { ...options.flags };
  let sessionName = options.sessionName;
  let workflowThreadNow = options.decisions?.workflowThread ?? false;
  let nameSets = 0;
  const fakePi = {
    on: (event: string, handler: Handler) =>
      handlers.set(event, [...(handlers.get(event) ?? []), handler]),
    events: {
      emit: (channel: string, data: { reply?: (answer: Promise<unknown>) => void }) => {
        if (channel === "pi-gui:decision-policy" && options.decisions) {
          const { all = "ask", values = {} } = options.decisions;
          const workflowThread = workflowThreadNow;
          const queued = options.decisions.queued ?? false;
          const resolved = (type: string) => (values as Record<string, string>)[type] ?? all;
          data.reply?.(
            Promise.resolve({
              values: new Proxy({}, { get: (_t, type) => resolved(String(type)) }),
              workflowThread,
              queued,
            }),
          );
        }
        return true;
      },
      on: () => () => {},
    },
    getSessionName: () => sessionName,
    setSessionName: (name: string) => {
      sessionName = name;
      nameSets++;
    },
    appendEntry: () => {},
    sendMessage: (
      message: { customType?: string; content?: string; display?: unknown },
      sendOptions?: { deliverAs?: unknown },
    ) => {
      if (message.customType === "lifecycle-task-state") {
        taskStates.push({
          content: message.content ?? "",
          display: message.display,
          deliverAs: sendOptions?.deliverAs,
        });
        sessionMessages.push({
          role: "custom",
          customType: message.customType,
          content: message.content,
          display: message.display,
        });
      } else messages.push(message);
    },
    registerTool: (tool: { name: string } & Tool) => tools.set(tool.name, tool),
    registerFlag: () => {},
    registerCommand: () => {},
    getFlag: (name: string) => flags[name],
    setModel: async () => true,
    getThinkingLevel: () => "medium",
    setThinkingLevel: () => {},
    registerMcpServer: () => {},
    unregisterMcpServer: () => {},
  };
  const asked: { title: string; message: string; options: { signal?: unknown; tabs?: unknown } }[] =
    [];
  const selected: { title: string; options: string[]; opts: { askUser?: boolean } | undefined }[] =
    [];
  const prompts: string[] = [];
  const statuses: (string | undefined)[] = [];
  const gateSignals: AbortSignal[] = [];
  const gateCalls: { model: unknown; reasoning: unknown }[] = [];
  const role = options.role ?? "lead";
  const ctx = {
    cwd: options.inPrimary ? main : root,
    hasUI: options.hasUI ?? true,
    signal: undefined,
    model: { provider: "p", id: "m" },
    thinkingLevel: "medium",
    sessionManager: {
      getEntries: () =>
        role === "none"
          ? []
          : [
              { type: "custom", customType: "lifecycle-role", data: { kind: "role", role } },
              ...(options.entries ?? []),
            ],
      getSessionId: () => "s",
      buildSessionProjection: () => ({ messages: sessionMessages }),
    },
    modelRegistry: {
      find: (provider: string, id: string) => ({ provider, id }),
      hasConfiguredAuth: () => !options.noAuth,
      complete: async (
        model: unknown,
        request: { messages: { content: { text: string }[] }[] },
        callOptions?: { signal?: AbortSignal; reasoning?: unknown },
      ) => {
        gateCalls.push({ model, reasoning: callOptions?.reasoning });
        const prompt = request.messages[0]?.content[0]?.text ?? "";
        prompts.push(prompt);
        if (options.gateHang) {
          const signal = callOptions?.signal;
          if (signal) gateSignals.push(signal);
          await new Promise<void>((resolve) => {
            if (!signal || signal.aborted) resolve();
            else signal.addEventListener("abort", () => resolve(), { once: true });
          });
          return { content: [], stopReason: "aborted" };
        }
        return { content: [{ type: "text", text: (options.gate ?? (() => PASS))(prompt) }] };
      },
    },
    ui: {
      setStatus: (_key: string, text: string | undefined) => {
        statuses.push(text);
      },
      confirm: async (
        title: string,
        message: string,
        opts: { signal?: unknown; tabs?: unknown },
      ) => {
        asked.push({ title, message, options: opts });
        return (options.confirm ?? (() => true))(title, message);
      },
      select: async (title: string, choices: string[], opts?: { askUser?: boolean }) => {
        selected.push({ title, options: choices, opts });
        await options.onSelect?.(title, choices);
        return options.select ? options.select(title, choices) : choices[0];
      },
    },
  };

  let started: Promise<void> | undefined;
  const start = () =>
    (started ??= (async () => {
      if (options.exec)
        createLifecycle(resolve(dirname(fileURLToPath(import.meta.url)), "../.."), {
          setupExec: options.exec,
        })(fakePi as never);
      else lifecycle(fakePi as never);
      for (const handler of handlers.get("session_start") ?? []) await handler({}, ctx);
    })());

  async function withPath<T>(run: () => Promise<T>): Promise<T> {
    const old = process.env.PATH;
    process.env.PATH = `${bin}${delimiter}${old}`;
    try {
      return await run();
    } finally {
      process.env.PATH = old;
    }
  }

  return {
    root,
    main,
    /** The current session name. */
    name: () => sessionName,
    /** Sets the session name as a user rename would. */
    rename: (name: string) => {
      sessionName = name;
    },
    /** How many times the plugin set the session name. */
    nameSets: () => nameSets,
    asked,
    selected,
    prompts,
    /** Every text the thread set on its status line, in order. */
    statuses,
    gateSignals,
    gateCalls,
    messages,
    taskStates,
    sessionMessages,
    taskState: () => taskStates.at(-1)?.content ?? "",
    /** A new plugin instance on the same session, as after a restart. */
    restart() {
      handlers.clear();
      tools.clear();
      started = undefined;
    },
    write,
    writePrimary: (rel: string, text: string) => {
      mkdirSync(dirname(join(main, rel)), { recursive: true });
      writeFileSync(join(main, rel), text);
    },
    openspecCalls: () => (existsSync(openspecLog) ? readFileSync(openspecLog, "utf8") : ""),
    state: () => withoutTimes(readState(root)),
    /** Runs the tool and returns its whole result. */
    async result(name: string, params: unknown) {
      await start();
      return withPath(() =>
        tools.get(name)!.execute("call", params, new AbortController().signal, undefined, ctx),
      );
    },
    /** Runs the tool and returns its reply text. */
    async call(
      name: string,
      params: unknown,
      hasUI?: boolean,
      run: {
        signal?: AbortSignal;
        onUpdate?: (update: { content: { type: string; text: string }[] }) => void;
      } = {},
    ): Promise<string> {
      await start();
      const tool = tools.get(name);
      if (!tool) throw new Error(`no tool ${name}`);
      const useCtx = hasUI === undefined ? ctx : { ...ctx, hasUI };
      return withPath(async () => {
        const reply = await tool.execute(
          "call",
          params,
          run.signal ?? new AbortController().signal,
          run.onUpdate,
          useCtx,
        );
        return reply.content.map((part) => part.text).join("\n");
      });
    },
    /** Another lead session of the same task, as a fork would be, whose cards the user confirms. */
    async otherLead(name: string, params: unknown): Promise<string> {
      const otherHandlers = new Map<string, Handler[]>();
      const otherTools = new Map<string, Tool>();
      lifecycle({
        ...fakePi,
        on: (event: string, handler: Handler) =>
          otherHandlers.set(event, [...(otherHandlers.get(event) ?? []), handler]),
        registerTool: (tool: { name: string } & Tool) => otherTools.set(tool.name, tool),
      } as never);
      const otherCtx = {
        ...ctx,
        sessionManager: {
          getEntries: () => [
            { type: "custom", customType: "lifecycle-role", data: { kind: "role", role: "lead" } },
          ],
          getSessionId: () => "other",
        },
        ui: { ...ctx.ui, confirm: async () => true },
      };
      for (const handler of otherHandlers.get("session_start") ?? []) await handler({}, otherCtx);
      const reply = await withPath(() =>
        otherTools
          .get(name)!
          .execute("other", params, new AbortController().signal, undefined, otherCtx),
      );
      return reply.content.map((part) => part.text).join("\n");
    },
    /** Runs the session_shutdown handlers, as pi does before it replaces or closes a session. */
    async shutdown() {
      await start();
      for (const handler of handlers.get("session_shutdown") ?? []) await handler({}, ctx);
    },
    hasTool: async (name: string) => {
      await start();
      return tools.has(name);
    },
    /** The first message of a thread: the input hook, then the run's start. */
    async input(text = "hello", event: Record<string, unknown> = {}) {
      await start();
      for (const handler of handlers.get("input") ?? []) await handler({ text, ...event }, ctx);
    },
    async agentStart() {
      await start();
      for (const handler of handlers.get("agent_start") ?? []) await handler({}, ctx);
    },
    /** The run another thread's message starts: no input event, a custom message instead. */
    async beforeAgentStartFromThread(content: string): Promise<{
      systemPrompt?: string;
      message?: { content: string };
    }> {
      await start();
      let result: { systemPrompt?: string; message?: { content: string } } = {};
      for (const handler of handlers.get("before_agent_start") ?? []) {
        result =
          ((await handler(
            {
              systemPrompt: "",
              messageType: "custom",
              message: { role: "custom", customType: "pi-gui.thread-message", content },
            },
            ctx,
          )) as typeof result) ?? result;
      }
      return result;
    },
    async beforeAgentStart(
      prompt = "hello",
      event: Record<string, unknown> = {},
    ): Promise<{
      systemPrompt?: string;
      message?: { content: string };
    }> {
      await start();
      let result: { systemPrompt?: string; message?: { content: string } } = {};
      for (const handler of handlers.get("before_agent_start") ?? []) {
        result =
          ((await handler(
            { prompt, systemPrompt: "", messageType: "user", ...event },
            ctx,
          )) as typeof result) ?? result;
      }
      return result;
    },
    /** Changes the `workflowThread` the host's decision-policy answer returns. */
    setWorkflowThread: (value: boolean) => {
      workflowThreadNow = value;
    },
    /** Runs every tool_call handler and returns the last block decision, or undefined. */
    async toolCall(
      toolName: string,
      input: unknown,
    ): Promise<{ block: boolean; reason: string } | undefined> {
      await start();
      let out: { block: boolean; reason: string } | undefined;
      for (const handler of handlers.get("tool_call") ?? []) {
        out = ((await handler({ toolName, toolCallId: "c", input }, ctx)) as typeof out) ?? out;
      }
      return out;
    },
    /** Runs every tool_result handler. */
    async toolResult(toolName: string, input: unknown, details: unknown = {}) {
      await start();
      for (const handler of handlers.get("tool_result") ?? [])
        await handler(
          { toolName, toolCallId: "c", input, details, isError: false, content: [] },
          ctx,
        );
    },
    /** Returns the block decision of the edit guard for a write to `rel`, or undefined. */
    async guard(
      rel: string,
      toolName = "write",
    ): Promise<{ block: boolean; reason: string } | undefined> {
      await start();
      let out: { block: boolean; reason: string } | undefined;
      for (const handler of handlers.get("tool_call") ?? []) {
        out =
          ((await handler(
            { toolName, toolCallId: "c", input: { path: join(root, rel) } },
            ctx,
          )) as typeof out) ?? out;
      }
      return out;
    },
  };
}
