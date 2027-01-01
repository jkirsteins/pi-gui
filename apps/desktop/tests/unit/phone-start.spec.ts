import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Message } from "../../../../crates/pi-remote-protocol/generated/pi-remote-protocol";
import type { SessionRef } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  createEmptyDesktopAppState,
  type DesktopAppState,
  type StartThreadInput,
  type WorkspaceRecord,
} from "../../contracts/desktop-state";
import { STARTED_BY_FLAG } from "../../contracts/extension-flags";
import { THINKING_OPTIONS, pickerModels } from "../../contracts/model-options";
import { newThreadStartInput, pickerFlags } from "../../contracts/new-thread";
import { MAX_PLAINTEXT_BYTES, messageBytes } from "../../electron/remote/phone-projection";
import {
  MODEL_LABEL_MAX_CHARS,
  handlePhoneStart,
  newThreadOptionsMessage,
  recordSentOptions,
  type PhoneStartHost,
} from "../../electron/remote/phone-start";
import { cutChars } from "../../electron/remote/phone-questions";
import { fakeHost } from "./phone-fake-host";
import { PhoneView, type PhoneViewHost } from "../../electron/remote/phone-view";

function workspace(id: string, extra: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    lastOpenedAt: "2026-01-01T00:00:00.000Z",
    kind: "primary",
    isGitRepository: true,
    usesOpenSpec: false,
    sessions: [],
    ...extra,
  };
}

const lifecycle = {
  path: "/lifecycle.ts",
  displayName: "lifecycle",
  enabled: true,
  flags: [STARTED_BY_FLAG],
  flagDetails: [{ name: STARTED_BY_FLAG, type: "string" }],
};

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
    extensions: [lifecycle],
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
      defaultThinkingLevel: "high",
      enabledModelPatterns: [],
    },
  } as unknown as RuntimeSnapshot;
  return {
    ...createEmptyDesktopAppState(),
    workspaces: [
      workspace("P1", { usesOpenSpec: true }),
      workspace("P2"),
      workspace("P3", { isGitRepository: false }),
    ],
    workspaceOrder: ["P1", "P2", "P3"],
    modelSettingsScopeMode: "per-repo",
    runtimeByWorkspace: { P1: runtime, P2: runtime },
    extensionFlagsByWorkspace: { P1: { "some-flag": true } },
  } as DesktopAppState;
}

function fakeStart(reject?: Error) {
  const starts: StartThreadInput[] = [];
  const host: PhoneStartHost = {
    snapshot: stateOf,
    startThread: async (input) => {
      starts.push(input);
      if (reject) throw reject;
      return { workspaceId: "P1", sessionId: "s9" } satisfies SessionRef;
    },
    takeAttachments: async () => ({ attachments: [] }),
    dropAttachments: () => undefined,
    sendOptions: () => undefined,
  };
  return { host, starts };
}

const start = (id: string, extra: Record<string, unknown>) => ({
  id,
  project: "P1",
  environment: "worktree",
  kind: "spec",
  text: "Hi",
  ...extra,
});

function send(project: string, state: DesktopAppState) {
  const options = newThreadOptionsMessage({ project }, state);
  if (options) recordSentOptions(options);
  return options;
}

async function answer(raw: unknown, host: PhoneStartHost) {
  return await handlePhoneStart(raw, host);
}

test("a valid phone start builds the new thread input and answers with the thread id", async () => {
  const { host, starts } = fakeStart();
  const first = await answer(
    start("a", { environment: "worktree", kind: "freeform", text: "Build it" }),
    host,
  );
  const second = await answer(start("b", { environment: "local", kind: "spec", text: "Hi" }), host);
  for (const [result, id] of [
    [first, "a"],
    [second, "b"],
  ] as const) {
    expect(result).toEqual({
      type: "command_result",
      content: { id, ok: true, thread: "P1:s9" },
    });
  }
  const common = {
    rootWorkspaceId: "P1",
    attachments: [],
    provider: "anthropic",
    modelId: "claude-x",
    billing: "api" as const,
    thinkingLevel: "high",
  };
  expect(starts).toEqual([
    {
      ...common,
      environment: "worktree",
      prompt: "Build it",
      extensionFlags: { "some-flag": true },
      freeform: true,
    },
    { ...common, environment: "local", prompt: "Hi", extensionFlags: { "some-flag": true } },
  ]);
  expect(starts[0]).toEqual(
    newThreadStartInput({
      ...common,
      environment: "worktree",
      prompt: "Build it",
      flags: { "some-flag": true },
      freeform: true,
    }),
  );
});

test("a refused phone start answers with the desktop's error and starts nothing", async () => {
  const { host, starts } = fakeStart();
  const cases: [Record<string, unknown>, string | undefined][] = [
    [{ project: "nope" }, "Unknown project"],
    [{ text: "" }, "The message is empty"],
    [{ text: "  " }, "The message is empty"],
    [{ text: "/compact" }, "Commands cannot be sent from the phone"],
    [{ text: "!ls" }, "Commands cannot be sent from the phone"],
    [
      { project: "P3", environment: "worktree" },
      "This project is not a git repository, so it has no worktree",
    ],
    [
      { environment: "local", kind: "freeform" },
      "Freeform is offered only for a worktree thread of an OpenSpec project with the lifecycle on",
    ],
    [
      { project: "P2", environment: "worktree", kind: "freeform" },
      "Freeform is offered only for a worktree thread of an OpenSpec project with the lifecycle on",
    ],
    [{ environment: "cloud" }, undefined],
    [{ text: 7 }, undefined],
    [{ project: undefined }, undefined],
  ];
  for (const [extra, error] of cases) {
    const result = await answer(start("x", extra), host);
    const content = (result as { content: Record<string, unknown> }).content;
    expect(content.ok, JSON.stringify(extra)).toBe(false);
    expect(content).not.toHaveProperty("thread");
    expect(String(content.error).length).toBeGreaterThan(0);
    if (error) expect(content.error).toBe(error);
  }
  expect(await answer(start("x".repeat(129), {}), host)).toBeUndefined();
  expect(starts).toEqual([]);

  const failing = fakeStart(new Error("Unknown workspace: P1"));
  expect(await answer(start("f", {}), failing.host)).toEqual({
    type: "command_result",
    content: { id: "f", ok: false, error: "Unknown workspace: P1" },
  });
});

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("pi-png-bytes"),
]);

async function phoneRig(models: unknown[] = []) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "phone-start-"));
  const root = path.join(dir, "remote-uploads");
  const state = stateOf(models);
  const sent: Message[] = [];
  const starts: StartThreadInput[] = [];
  const fake = fakeHost(state).host;
  const host: PhoneViewHost = {
    projects: fake.projects,
    runs: fake.runs,
    snapshot: () => state,
    subscribe: () => () => undefined,
    subscribeToExtensionUi: () => () => undefined,
    getThreadTranscript: async () => undefined,
    send: (message) => sent.push(message),
    uploads: { root, measure: () => undefined },
    readProjectIcon: async () => undefined,
    start: {
      snapshot: () => state,
      startThread: async (input) => {
        starts.push(input);
        return { workspaceId: "P1", sessionId: "s9" } satisfies SessionRef;
      },
    },
    create: fake.create,
    commands: {
      snapshot: () => state,
      submit: async () => undefined,
      stop: async () => undefined,
      archive: async () => state,
    },
  };
  const view = new PhoneView(host);
  const until = async (check: () => boolean | Promise<boolean>, what: string) => {
    for (let tries = 0; tries < 400; tries += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const uploadResults = () =>
    sent.flatMap((message) => (message.type === "upload_result" ? [message.content] : []));
  const uploaded = async (id: string) => {
    await until(() => uploadResults().some((entry) => entry.upload === id), `upload ${id}`);
    return uploadResults().find((entry) => entry.upload === id)!;
  };
  const upload = async (
    id: string,
    command: string,
    name: string,
    kind: "image" | "file",
    bytes: Buffer,
  ) => {
    view.receive({
      type: "upload_start",
      content: { upload: id, command, kind, name, size: bytes.length },
    });
    view.receive({
      type: "upload_chunk",
      content: { upload: id, offset: 0, data: bytes.toString("base64") },
    });
    expect(await uploaded(id)).toMatchObject({ ok: true });
  };
  const startMessage = (id: string, extra: Record<string, unknown>) =>
    ({
      type: "start_thread",
      content: { id, project: "P1", environment: "local", kind: "spec", text: "Hi", ...extra },
    }) as unknown as Message;
  const results = () =>
    sent.flatMap((message) => (message.type === "command_result" ? [message.content] : []));
  const answered = async (id: string) => {
    await until(() => results().some((entry) => entry.id === id), `result ${id}`);
    return results().find((entry) => entry.id === id)!;
  };
  const files = async (): Promise<string[]> => {
    const found: string[] = [];
    const walk = async (folder: string): Promise<void> => {
      for (const entry of await fs.readdir(folder, { withFileTypes: true }).catch(() => [])) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) await walk(full);
        else found.push(full);
      }
    };
    await walk(root);
    return found;
  };
  return { view, sent, starts, until, upload, startMessage, results, answered, files, root, state };
}

test("new thread options list the desktop picker's models and thinking levels", async () => {
  const rig = await phoneRig();
  const request = (project: unknown) =>
    rig.view.receive({ type: "new_thread_options_request", content: { project } } as never);
  request("P1");
  const options = rig.sent.filter((message) => message.type === "new_thread_options");
  expect(options).toHaveLength(1);
  const runtime = rig.state.runtimeByWorkspace.P1;
  const expected = pickerModels(runtime).map((entry) => ({
    provider: entry.providerId,
    model: entry.modelId,
    label: entry.label,
  }));
  expect(expected.map((entry) => entry.model)).toEqual(["claude-b", "claude-x"]);
  expect(options[0]).toEqual({
    type: "new_thread_options",
    content: {
      project: "P1",
      models: expected,
      default_model: { provider: "anthropic", model: "claude-x" },
      thinking_levels: THINKING_OPTIONS.map((option) => option.value),
      default_thinking_level: "high",
    },
  });

  const many = Array.from({ length: 2000 }, (_, index) =>
    model("anthropic", `m-${String(index).padStart(4, "0")}`, "L".repeat(100)),
  );
  const big = await phoneRig(many);
  big.view.receive({ type: "new_thread_options_request", content: { project: "P1" } });
  const answer = big.sent.find((message) => message.type === "new_thread_options");
  expect(answer?.type).toBe("new_thread_options");
  const models = (answer as Extract<Message, { type: "new_thread_options" }>).content.models ?? [];
  const all = pickerModels(big.state.runtimeByWorkspace.P1);
  expect(models.length).toBeGreaterThan(0);
  expect(models.length).toBeLessThan(2000);
  expect(models).toEqual(
    all.slice(0, models.length).map((entry) => ({
      provider: entry.providerId,
      model: entry.modelId,
      label: cutChars(entry.label, MODEL_LABEL_MAX_CHARS),
    })),
  );
  expect(messageBytes(answer as Message)).toBeLessThanOrEqual(MAX_PLAINTEXT_BYTES);

  const quiet = await phoneRig();
  quiet.view.receive({ type: "new_thread_options_request", content: { project: "nope" } });
  quiet.view.receive({ type: "new_thread_options_request", content: { project: 7 } } as never);
  expect(quiet.sent).toEqual([]);
});

test("a phone start with an image, a file, a model and a thinking level starts the thread with all of them", async () => {
  const rig = await phoneRig();
  rig.view.receive({ type: "new_thread_options_request", content: { project: "P1" } });
  const note = Buffer.from("note one");
  await rig.upload("c1-0", "c1", "a.png", "image", PNG);
  await rig.upload("c1-1", "c1", "n.txt", "file", note);
  rig.view.receive(
    rig.startMessage("c1", {
      text: "",
      model: { provider: "anthropic", model: "claude-b" },
      thinking_level: "low",
      attachments: ["c1-0", "c1-1"],
    }),
  );
  await rig.answered("c1");
  expect(rig.results()).toEqual([{ id: "c1", ok: true, thread: "P1:s9" }]);
  expect(rig.starts).toHaveLength(1);
  const file = path.join(rig.root, "new-thread", "P1", "n.txt");
  const withoutIds = (input: StartThreadInput) => ({
    ...input,
    attachments: input.attachments.map(({ id: _id, ...rest }) => rest),
  });
  expect(withoutIds(rig.starts[0]!)).toEqual(
    withoutIds(
      newThreadStartInput({
        rootWorkspaceId: "P1",
        environment: "local",
        prompt: "",
        attachments: [
          {
            id: "x",
            kind: "image",
            name: "a.png",
            mimeType: "image/png",
            data: PNG.toString("base64"),
          },
          {
            id: "y",
            kind: "file",
            name: "n.txt",
            mimeType: "application/octet-stream",
            fsPath: file,
            sizeBytes: note.length,
          },
        ],
        provider: "anthropic",
        modelId: "claude-b",
        billing: "api",
        thinkingLevel: "low",
        flags: {
          "some-flag": true,
          ...pickerFlags({ modelId: "claude-b", thinkingLevel: "low" }),
        },
        freeform: false,
      }),
    ),
  );
  expect(await fs.readFile(file)).toEqual(note);

  await rig.upload("c2-0", "c2", "m.txt", "file", Buffer.from("m"));
  rig.view.receive(rig.startMessage("c2", { attachments: ["c2-0"] }));
  await rig.answered("c2");
  expect(rig.starts).toHaveLength(2);
  const second = rig.starts[1]!;
  expect([second.provider, second.modelId, second.thinkingLevel]).toEqual([
    "anthropic",
    "claude-x",
    "high",
  ]);
  expect(second.extensionFlags).toEqual({ "some-flag": true });
  expect(second.attachments.map((entry) => ("fsPath" in entry ? entry.fsPath : ""))).toEqual([
    path.join(rig.root, "new-thread", "P1", "m.txt"),
  ]);
});

test("a phone start with a bad model, thinking level or attachment is refused and starts nothing", async () => {
  const rig = await phoneRig();
  await rig.upload("c5-0", "c5", "x.txt", "file", Buffer.from("x"));
  const cases: [string, Record<string, unknown>, string | undefined][] = [
    [
      "a1",
      { model: { provider: "anthropic", model: "claude-off" } },
      "This model is not enabled on the desktop.",
    ],
    [
      "a2",
      { model: { provider: "openai", model: "gone" } },
      "This model is not enabled on the desktop.",
    ],
    [
      "a3",
      { model: { provider: "anthropic", model: "nope" } },
      "This model is not enabled on the desktop.",
    ],
    ["a4", { thinking_level: "turbo" }, "Unknown thinking level."],
    ["c9", { attachments: ["c9-0"] }, "An attachment is missing. Send again."],
    ["c5", { attachments: ["c5-0", "c5-0"] }, "An attachment is listed twice"],
    ["a7", { text: "" }, "The message is empty"],
    ["a8", { model: { model: "claude-x" } }, undefined],
    ["a9", { attachments: "c1-0" }, undefined],
  ];
  for (const [id, extra, error] of cases) {
    rig.view.receive(rig.startMessage(id, extra));
    const result = await rig.answered(id);
    expect(result, id).toMatchObject({ ok: false });
    expect(result).not.toHaveProperty("thread");
    if (error === undefined) {
      expect(typeof result.error === "string" && result.error.length > 0, id).toBe(true);
    } else {
      expect(result.error, id).toBe(error);
    }
  }
  await rig.upload("c6-0", "c6", "k.txt", "file", Buffer.from("k"));
  rig.view.receive(
    rig.startMessage("c6", {
      model: { provider: "anthropic", model: "claude-off" },
      attachments: ["c6-0"],
    }),
  );
  await rig.answered("c6");
  expect(rig.results().find((entry) => entry.id === "c6")?.error).toBe(
    "This model is not enabled on the desktop.",
  );
  expect(rig.starts).toEqual([]);
  await rig.until(async () => (await rig.files()).length === 0, "no files left");
});

const R = (name: string) => `s-${name.padStart(22, "0")}`;

test("a repeated start id starts one thread and every repeat gets its answer", async () => {
  const held = (reject?: Error) => {
    const starts: StartThreadInput[] = [];
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const host: PhoneStartHost = {
      snapshot: stateOf,
      startThread: async (input) => {
        starts.push(input);
        await gate;
        if (reject) throw reject;
        return { workspaceId: "P1", sessionId: "s9" } satisfies SessionRef;
      },
      takeAttachments: async () => ({ attachments: [] }),
      dropAttachments: () => undefined,
      sendOptions: () => undefined,
    };
    return { host, starts, release };
  };
  const ok = (id: string, thread = "P1:s9") => ({
    type: "command_result",
    content: { id, ok: true, thread },
  });
  const one = held();
  const first = handlePhoneStart(start(R("repeat-a"), {}), one.host);
  const second = handlePhoneStart(start(R("repeat-a"), {}), one.host);
  one.release();
  expect(await first).toEqual(ok(R("repeat-a")));
  expect(await second).toEqual(ok(R("repeat-a")));
  expect(one.starts).toHaveLength(1);
  expect(await answer(start(R("repeat-a"), {}), one.host)).toEqual(ok(R("repeat-a")));
  expect(await answer(start(R("repeat-b"), {}), one.host)).toEqual(ok(R("repeat-b")));
  expect(one.starts).toHaveLength(2);

  const failing = held(new Error("git worktree add failed"));
  failing.release();
  const failed = {
    type: "command_result",
    content: { id: R("repeat-f"), ok: false, error: "git worktree add failed" },
  };
  expect(await answer(start(R("repeat-f"), {}), failing.host)).toEqual(failed);
  expect(await answer(start(R("repeat-f"), {}), failing.host)).toEqual(failed);
  expect(failing.starts).toHaveLength(1);

  one.starts.length = 0;
  for (let n = 0; n < 100; n += 1) await answer(start(R(`fill-${n}`), {}), one.host);
  expect(one.starts).toHaveLength(100);
  await answer(start(R("fill-0"), {}), one.host);
  expect(one.starts).toHaveLength(100);
  await answer(start(R("repeat-f"), {}), failing.host);
  expect(failing.starts).toHaveLength(2);
  await answer(start(R("repeat-a"), {}), one.host);
  expect(one.starts).toHaveLength(101);

  const legacyA = fakeStart();
  const legacyB = fakeStart();
  expect(await answer(start("c1", { text: "First" }), legacyA.host)).toMatchObject({
    content: { id: "c1", ok: true },
  });
  expect(await answer(start("c1", { project: "P2", text: "Second" }), legacyB.host)).toMatchObject({
    content: { id: "c1", ok: true },
  });
  expect(legacyA.starts).toHaveLength(1);
  expect(legacyB.starts).toHaveLength(1);
});

test("a phone start bills to the type its label shows", async () => {
  const state = stateOf([model("openai-codex", "gpt-x", "GPT X")]);
  const runtime = state.runtimeByWorkspace.P1!;
  const billed = {
    ...runtime,
    providers: [
      { id: "anthropic", hasAuth: true, billing: { plan: true, api: true } },
      { id: "openai-codex", hasAuth: true, billing: { plan: true, api: false } },
    ],
    settings: { ...runtime.settings, defaultBilling: "api" },
  } as unknown as RuntimeSnapshot;
  const host = fakeStart();
  const billedState = { ...state, runtimeByWorkspace: { P1: billed } };
  host.host.snapshot = () => billedState;

  const labels = send("P1", billedState);
  if (labels?.type !== "new_thread_options") throw new Error("no options");
  expect(labels.content.models?.map((entry) => [entry.provider, entry.label])).toEqual([
    ["anthropic", "Anthropic - B - API key"],
    ["anthropic", "Anthropic - X - API key"],
    ["openai-codex", "OpenAI - GPT X - Plan"],
  ]);

  await answer(start("none", {}), host.host);
  await answer(start("other", { model: { provider: "anthropic", model: "claude-b" } }), host.host);
  await answer(start("codex", { model: { provider: "openai-codex", model: "gpt-x" } }), host.host);
  expect(host.starts.map((input) => input.billing)).toEqual(["api", "api", "plan"]);
});

test("a phone start is refused when its billing changed after the list was sent", async () => {
  const base = stateOf();
  const at = (plan: boolean, defaultModelId = "claude-x") => {
    const runtime = base.runtimeByWorkspace.P1!;
    const billed = {
      ...runtime,
      providers: [{ id: "anthropic", hasAuth: true, billing: { plan: true, api: !plan } }],
      settings: { ...runtime.settings, defaultModelId, defaultBilling: "api" },
    } as unknown as RuntimeSnapshot;
    return { ...base, runtimeByWorkspace: { P2: billed } };
  };
  let state = at(false);
  const sent: (Message | undefined)[] = [];
  const { host, starts } = fakeStart();
  host.snapshot = () => state;
  host.sendOptions = (project) => sent.push(send(project, state));
  const go = (id: string, extra: Record<string, unknown> = {}) =>
    answer(start(R(id), { project: "P2", ...extra }), host);
  const pick = { model: { provider: "anthropic", model: "claude-b" } };
  const refused = (id: string) => ({
    type: "command_result",
    content: {
      id: R(id),
      ok: false,
      error: "The model or its billing changed on the desktop. Check it and start again.",
    },
  });

  // Nothing was sent for this project yet: a pick cannot be checked, a start without one can.
  expect(await go("unasked", pick)).toEqual(refused("unasked"));
  expect(sent).toHaveLength(1);
  expect(await go("first", pick)).toMatchObject({ content: { ok: true } });

  state = at(true);
  expect(await go("picked", pick)).toEqual(refused("picked"));
  expect(sent).toHaveLength(2);
  expect(await go("picked", pick)).toEqual(refused("picked"));
  expect(sent).toHaveLength(2);
  expect(await go("again", pick)).toMatchObject({ content: { ok: true } });
  expect(starts.map((input) => input.billing)).toEqual(["api", "plan"]);

  state = at(true, "claude-b");
  expect(await go("default")).toEqual(refused("default"));
  expect(await go("default-again")).toMatchObject({ content: { ok: true } });
  expect(starts.map((input) => input.billing)).toEqual(["api", "plan", "api"]);
  expect(starts.at(-1)?.modelId).toBe("claude-b");
});

test("a default without a saved billing type is refused when the one its label showed changed", async () => {
  const base = stateOf();
  const at = (plan: boolean) => {
    const runtime = base.runtimeByWorkspace.P1!;
    const billed = {
      ...runtime,
      providers: [{ id: "anthropic", hasAuth: true, billing: { plan, api: true } }],
      settings: { ...runtime.settings, defaultModelId: "claude-x" },
    } as unknown as RuntimeSnapshot;
    return { ...base, runtimeByWorkspace: { P3: billed } };
  };
  let state = at(false);
  const { host, starts } = fakeStart();
  const go = (id: string, showsOptions = true) =>
    answer(start(R(id), { project: "P3", environment: "local" }), {
      ...host,
      showsOptions,
      snapshot: () => state,
      sendOptions: (project) => void send(project, state),
    });
  const expectRefused = async (id: string) =>
    expect(await go(id)).toMatchObject({
      content: { ok: false, error: expect.stringMatching(/billing changed on the desktop/) },
    });

  // A phone that never shows options has no label to keep to.
  expect(await go("old-phone", false)).toMatchObject({ content: { ok: true } });
  await expectRefused("nothing-sent");
  expect(await go("shown")).toMatchObject({ content: { ok: true } });
  state = at(true);
  await expectRefused("plan-added");
  expect(await go("shown-again")).toMatchObject({ content: { ok: true } });
  expect(starts.map((input) => input.billing)).toEqual(["api", "api", "plan"]);
});

/** A phone view on a project with no loaded runtime, whose model load the test finishes. */
function viewOfUnloaded(project: string) {
  const base = stateOf();
  const unloaded = {
    ...base,
    workspaces: [workspace(project)],
    workspaceOrder: [project],
    runtimeByWorkspace: {},
  };
  const loaded = { ...unloaded, runtimeByWorkspace: { [project]: base.runtimeByWorkspace.P1! } };
  const fake = fakeHost(unloaded);
  let finish!: (error?: Error) => void;
  const load = new Promise<void>((resolve, reject) => {
    finish = (error) => {
      if (error) return reject(error);
      fake.replaceState(loaded);
      resolve();
    };
  });
  const view = new PhoneView({ ...fake.host, phoneVersion: 18, loadModels: () => load });
  const results = () =>
    fake.sent.flatMap(({ message }) =>
      message.type === "command_result" ? [message.content] : [],
    );
  const lists = () =>
    fake.sent.flatMap(({ message }) =>
      message.type === "new_thread_options" ? [message.content] : [],
    );
  const go = async (id: string) => {
    view.receive({
      type: "start_thread",
      content: start(R(id), { project, environment: "local" }) as never,
    });
    await expect.poll(() => results().some((result) => result.id === R(id))).toBe(true);
    return results().find((result) => result.id === R(id))!;
  };
  return { view, go, finish, lists };
}

test("a refused start of a project that is not loaded sends the loaded list", async () => {
  const { view, go, finish, lists } = viewOfUnloaded("P4");
  expect(await go("unloaded")).toMatchObject({ ok: false });
  // Nothing reached the phone yet, so there is still no list to check a start against.
  expect(await go("while-loading")).toMatchObject({ ok: false });
  expect(lists()).toEqual([]);
  finish();
  await expect.poll(() => lists().length).toBe(2);
  expect(lists()[0]?.default_model).toEqual({ provider: "anthropic", model: "claude-x" });
  expect(await go("loaded")).toMatchObject({ ok: true });
  view.dispose();
});

test("a list that never left is not what the phone was shown", async () => {
  const gone = viewOfUnloaded("P5");
  expect(await gone.go("gone")).toMatchObject({ ok: false });
  gone.view.dispose();
  gone.finish();
  const next = viewOfUnloaded("P5");
  expect(await next.go("next")).toMatchObject({ ok: false });
  expect(gone.lists()).toEqual([]);
  // A failed load sends the empty list, and that one counts.
  next.finish(new Error("broken package"));
  await expect.poll(() => next.lists().length).toBe(1);
  expect(next.lists()[0]?.models).toBeUndefined();
  expect(await next.go("after-failure")).toMatchObject({ ok: true });
  next.view.dispose();
});
