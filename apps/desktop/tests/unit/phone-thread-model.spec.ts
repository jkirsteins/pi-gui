import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { THINKING_OPTIONS, pickerModels } from "../../contracts/model-options";
import { MAX_PLAINTEXT_BYTES, messageBytes } from "../../electron/remote/phone-projection";
import { MODEL_LABEL_MAX_CHARS } from "../../electron/remote/phone-start";
import { cutChars } from "../../electron/remote/phone-questions";
import { PhoneView } from "../../electron/remote/phone-view";
import { sessionKey } from "@pi-gui/session-driver";
import { createConversationOwner } from "../../electron/conversation/app-store-composer";
import { handlePhoneCommand } from "../../electron/remote/phone-commands";
import { fakeHost, session } from "./phone-fake-host";

const model = (providerId: string, modelId: string, label: string, extra = {}) => ({
  available: true,
  scope: "on",
  providerId,
  providerName: providerId === "anthropic" ? "Anthropic" : "OpenAI",
  modelId,
  label,
  ...extra,
});

function stateOf(extraModels: unknown[] = []): DesktopAppState {
  const runtime = {
    extensions: [],
    providers: ["anthropic", "openai"].map((id) => ({
      id,
      hasAuth: true,
      billing: { plan: false, api: true },
    })),
    models: [
      model("anthropic", "claude-x", "Claude X"),
      model("anthropic", "claude-b", "Claude B"),
      model("anthropic", "claude-off", "Claude Off", { scope: "off" }),
      model("openai", "gone", "Gone", { available: false }),
      ...extraModels,
    ],
    settings: {
      defaultProvider: "anthropic",
      defaultModelId: "claude-x",
      enabledModelPatterns: [],
    },
  } as unknown as RuntimeSnapshot;
  const otherRuntime = {
    extensions: [],
    providers: ["anthropic", "openai"].map((id) => ({
      id,
      hasAuth: true,
      billing: { plan: false, api: true },
    })),
    models: [model("openai", "other", "Other")],
    settings: { defaultProvider: "openai", defaultModelId: "other", enabledModelPatterns: [] },
  } as unknown as RuntimeSnapshot;
  const first: WorkspaceRecord = {
    id: "W0",
    name: "W0",
    path: "/tmp/W0",
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [session("s0", "Zero")],
  };
  const workspace: WorkspaceRecord = {
    id: "W1",
    name: "W1",
    path: "/tmp/W1",
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "worktree",
    isGitRepository: true,
    usesOpenSpec: true,
    sessions: [
      session("s1", "One"),
      session("run", "Running", { status: "running" }),
      session("lead", "Lead"),
      session("worker", "Worker"),
    ],
  };
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [first, workspace],
    workspaceOrder: ["W0", "W1"],
    modelSettingsScopeMode: "per-repo",
    runtimeByWorkspace: { W0: otherRuntime, W1: runtime },
    childThreadLinks: [
      {
        id: "d1",
        parentWorkspaceId: "W1",
        parentSessionId: "lead",
        childWorkspaceId: "W1",
        childSessionId: "worker",
        title: "Worker",
        status: "complete",
        role: "designer",
      },
    ],
  } as unknown as DesktopAppState;
}

function rig(extraModels: unknown[] = []) {
  const state = stateOf(extraModels);
  const fake = fakeHost(state);
  const view = new PhoneView(fake.host);
  const until = async (check: () => boolean, what: string) => {
    for (let tries = 0; tries < 400; tries += 1) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const results = () =>
    fake.sent.map((entry) => entry.message).filter((message) => message.type === "command_result");
  const command = async (id: string, thread: string, action: unknown) => {
    const before = results().length;
    view.receive({ type: "command", content: { id, thread, action } } as never);
    await until(() => results().length > before, `result of ${id}`);
  };
  return { state, fake, view, results, command };
}

test("thread model options list the desktop composer picker's models and thinking levels", () => {
  const r = rig();
  const request = (thread: unknown) =>
    r.view.receive({ type: "thread_model_options_request", content: { thread } } as never);
  request("W1:s1");
  const sent = r.fake.sent.map((entry) => entry.message);
  expect(sent).toHaveLength(1);
  const all = pickerModels(r.state.runtimeByWorkspace.W1);
  expect(all.map((entry) => entry.modelId)).toEqual(["claude-b", "claude-x"]);
  expect(pickerModels(r.state.runtimeByWorkspace.W0).map((entry) => entry.modelId)).toEqual([
    "other",
  ]);
  expect(sent[0]).toEqual({
    type: "thread_model_options",
    content: {
      thread: "W1:s1",
      models: all.map((entry) => ({
        provider: entry.providerId,
        model: entry.modelId,
        label: entry.label,
      })),
      thinking_levels: THINKING_OPTIONS.map((option) => option.value),
    },
  });

  const many = Array.from({ length: 2000 }, (_, index) =>
    model("anthropic", `m-${String(index).padStart(4, "0")}`, "L".repeat(100)),
  );
  const big = rig(many);
  big.view.receive({ type: "thread_model_options_request", content: { thread: "W1:s1" } });
  const answer = big.fake.sent[0]?.message as Extract<Message, { type: "thread_model_options" }>;
  expect(answer.type).toBe("thread_model_options");
  const models = answer.content.models ?? [];
  const everything = pickerModels(big.state.runtimeByWorkspace.W1);
  expect(models.length).toBeGreaterThan(0);
  expect(models.length).toBeLessThan(2000);
  expect(models).toEqual(
    everything.slice(0, models.length).map((entry) => ({
      provider: entry.providerId,
      model: entry.modelId,
      label: cutChars(entry.label, MODEL_LABEL_MAX_CHARS),
    })),
  );
  expect(messageBytes(answer)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);

  const quiet = rig();
  quiet.view.receive({ type: "thread_model_options_request", content: { thread: "nope" } });
  quiet.view.receive({ type: "thread_model_options_request", content: { thread: 7 } } as never);
  expect(quiet.fake.sent).toEqual([]);
});

test("a phone pick changes the thread, and a pick the desktop picker would not allow changes nothing", async () => {
  const r = rig();
  const ref = { workspaceId: "W1", sessionId: "s1" };
  const model = (provider: string, id: string) => ({
    type: "set_model",
    content: { provider, model: id },
  });
  await r.command("c1", "W1:s1", model("anthropic", "claude-b"));
  await r.command("c2", "W1:s1", { type: "set_thinking_level", content: { level: "high" } });
  expect(r.results()).toEqual([
    { type: "command_result", content: { id: "c1", ok: true } },
    { type: "command_result", content: { id: "c2", ok: true } },
  ]);
  expect(r.fake.modelChanges).toEqual([
    { ref, provider: "anthropic", modelId: "claude-b", billing: "api" },
  ]);
  expect(r.fake.thinkingChanges).toEqual([{ ref, level: "high" }]);

  const notEnabled = "This model is not enabled on the desktop.";
  const refused: [string, string, unknown, string | undefined][] = [
    ["r1", "W1:s1", model("anthropic", "claude-off"), notEnabled],
    ["r2", "W1:s1", model("openai", "gone"), notEnabled],
    ["r3", "W1:s1", model("anthropic", "nope"), notEnabled],
    [
      "r4",
      "W1:s1",
      { type: "set_thinking_level", content: { level: "turbo" } },
      "Unknown thinking level.",
    ],
    ["r5", "W1:run", model("anthropic", "claude-b"), "The thread is running."],
    ["r6", "W1:worker", model("anthropic", "claude-b"), "This thread is read-only."],
    ["r7", "W1:s1", model("", "claude-b"), undefined],
    ["r8", "W1:s1", { type: "set_thinking_level", content: {} }, undefined],
  ];
  for (const [id, thread, action, error] of refused) {
    await r.command(id, thread, action);
    const result = r.results().at(-1) as Extract<Message, { type: "command_result" }>;
    expect(result.content.id).toBe(id);
    expect(result.content.ok, id).toBe(false);
    expect(typeof result.content.error, id).toBe("string");
    expect((result.content.error ?? "").length, id).toBeGreaterThan(0);
    if (error) expect(result.content.error, id).toBe(error);
  }
  expect(r.fake.modelChanges).toHaveLength(1);
  expect(r.fake.thinkingChanges).toHaveLength(1);
});

test("a pick the runtime refuses answers with the runtime's reason", async () => {
  const sessionConfigBySession = new Map<string, unknown>();
  const host = {
    picksOf: () => ({ model: false }),
    recordPick: () => undefined,
    initialize: async () => undefined,
    conversationState: { sessionConfigBySession },
    driver: {
      setSessionModel: async () => {
        throw new Error("No API key for anthropic.");
      },
      setSessionThinkingLevel: async () => {
        throw new Error("The model has no thinking levels.");
      },
    },
    withErrorHandling: async (task: () => Promise<unknown>) => {
      try {
        return await task();
      } catch {
        return { error: "snapshot" };
      }
    },
  };
  const owner = createConversationOwner(host as never);
  const commands = {
    ...fakeHost(stateOf()).host.commands,
    snapshot: () => stateOf(),
    setModel: (ref, provider, modelId, billing) =>
      owner.setSessionModelFromPhone(ref, provider, modelId, billing),
    setThinkingLevel: (ref, level) => owner.setSessionThinkingLevelFromPhone(ref, level),
  } as Parameters<typeof handlePhoneCommand>[1];
  const send = (id: string, action: unknown) =>
    handlePhoneCommand({ id, thread: "W1:s1", action }, commands);
  expect(
    await send("c1", { type: "set_model", content: { provider: "anthropic", model: "claude-b" } }),
  ).toEqual({
    type: "command_result",
    content: { id: "c1", ok: false, error: "No API key for anthropic." },
  });
  expect(await send("c2", { type: "set_thinking_level", content: { level: "high" } })).toEqual({
    type: "command_result",
    content: { id: "c2", ok: false, error: "The model has no thinking levels." },
  });
  expect(sessionConfigBySession.get(sessionKey({ workspaceId: "W1", sessionId: "s1" }))).toBe(
    undefined,
  );
});

test("the phone gets one named entry per model", async () => {
  const r = rig();
  const runtime = r.state.runtimeByWorkspace.W1!;
  const anthropic = runtime.providers.find((provider) => provider.id === "anthropic")!;
  Object.assign(anthropic, { billing: { plan: true, api: true } });
  Object.assign(r.state.runtimeByWorkspace, { W0: runtime });
  const thread = r.state.workspaces[1]!.sessions[0]!;
  Object.assign(thread, {
    config: { provider: "anthropic", modelId: "claude-x", billing: "api" },
  });

  r.view.receive({ type: "new_thread_options_request", content: { project: "W0" } } as never);
  r.view.receive({ type: "thread_model_options_request", content: { thread: "W1:s1" } });
  const labelsOf = (type: string) => {
    const message = r.fake.sent
      .map((entry) => entry.message)
      .findLast((entry) => entry.type === type);
    return (message as Extract<Message, { type: "thread_model_options" }>).content.models
      ?.filter((entry) => entry.provider === "anthropic")
      .map((entry) => entry.label);
  };
  expect(labelsOf("new_thread_options")).toEqual(["Anthropic - B - Plan", "Anthropic - X - Plan"]);
  expect(labelsOf("thread_model_options")).toEqual([
    "Anthropic - B - API key",
    "Anthropic - X - API key",
  ]);

  const pick = (id: string, model: string) =>
    r.command(id, "W1:s1", { type: "set_model", content: { provider: "anthropic", model } });
  const ref = { workspaceId: "W1", sessionId: "s1" };
  await pick("c1", "claude-b");
  expect(r.fake.modelChanges).toStrictEqual([
    { ref, provider: "anthropic", modelId: "claude-b", billing: "api" },
  ]);

  Object.assign(anthropic, { billing: { plan: true, api: false } });
  r.view.receive({ type: "thread_model_options_request", content: { thread: "W1:s1" } });
  expect(labelsOf("thread_model_options")).toEqual([
    "Anthropic - B - Plan",
    "Anthropic - X - Plan",
  ]);
  await pick("c2", "claude-x");
  expect(r.fake.modelChanges.at(-1)).toStrictEqual({
    ref,
    provider: "anthropic",
    modelId: "claude-x",
    billing: "plan",
  });
});

test("a failed model load still gets an answer, and loaded models are not loaded again", async () => {
  const fake = fakeHost({ ...stateOf(), runtimeByWorkspace: {} });
  const loads: string[] = [];
  const view = new PhoneView({
    ...fake.host,
    loadModels: async (workspaceId) => {
      loads.push(workspaceId);
      throw new Error("load failed");
    },
  });
  const ask = () => {
    view.receive({ type: "thread_model_options_request", content: { thread: "W1:s1" } });
    view.receive({ type: "new_thread_options_request", content: { project: "W0" } } as never);
  };
  const answers = () =>
    fake.sent.map((entry) => entry.message) as Extract<Message, { type: "thread_model_options" }>[];
  // Where each answer goes; the phone drops one that names another thread or project.
  const destinations = (from: number) =>
    fake.sent
      .slice(from)
      .map(({ message }) =>
        message.type === "thread_model_options"
          ? [message.type, message.content.thread]
          : message.type === "new_thread_options"
            ? [message.type, message.content.project]
            : [message.type],
      )
      .sort();
  const asked = [
    ["new_thread_options", "W0"],
    ["thread_model_options", "W1:s1"],
  ];
  ask();
  await expect.poll(() => answers().length).toBe(2);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(loads).toEqual(["W1", "W0"]);
  expect(destinations(0)).toEqual(asked);
  for (const answer of answers()) {
    expect(answer.content.models ?? []).toEqual([]);
    expect(answer.content.thinking_levels).toEqual(THINKING_OPTIONS.map((option) => option.value));
  }

  fake.setState(stateOf());
  ask();
  await expect.poll(() => answers().length).toBe(4);
  expect(destinations(2)).toEqual(asked);
  for (const answer of answers().slice(2)) expect(answer.content.models?.length).toBeGreaterThan(0);
  expect(loads).toEqual(["W1", "W0"]);
  view.dispose();
});
