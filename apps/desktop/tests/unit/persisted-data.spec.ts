import fsp, { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { readPersistedUiState } from "../../electron/persistence/app-store-persistence";
import { writePersistedUiState } from "../../electron/persistence/ui-state-file";
import { AttachmentStore } from "../../electron/persistence/attachment-store";

for (const invalid of [
  { version: 99, composerDraft: "future data" },
  { version: 15, composerDraftsBySession: { one: 42 } },
  { version: 15, workspaceOrder: ["valid", null] },
  { version: 15, orchestrationChildren: [null] },
  { version: 15, appGlobalModelSettings: { defaultThinkingLevel: "unknown" } },
  { version: 15, futureData: "retain" },
  { version: 15, notificationPreferences: { futureSetting: true } },
  { version: 16, lastInteractedAtBySession: { one: 42 } },
  { version: 17, threadGrouping: "priority" },
  { version: 19, extensionFlagsByWorkspace: { ws: { retries: 3 } } },
  { version: 19, extensionFlagsBySession: { "ws:sess": ["plan"] } },
  { version: 19, collapsedWorkspaceIds: ["alpha", 42] },
  [],
]) {
  test(`preserves invalid UI state ${JSON.stringify(invalid)}`, async () => {
    const path = join(await mkdtemp(join(tmpdir(), "ui-state-validation-")), "ui-state.json");
    const original = JSON.stringify(invalid);
    await writeFile(path, original);
    await expect(readPersistedUiState(path)).rejects.toThrow(/Invalid ui-state/);
    await expect(writePersistedUiState(path, { composerDraft: "replacement" })).rejects.toThrow(
      /Invalid ui-state/,
    );
    expect(await readFile(path, "utf8")).toBe(original);
  });
}

test("a saved state with the old quick answers switch loads and drops it", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-quick-answers-")), "ui-state.json");
  await writeFile(
    path,
    JSON.stringify({ version: 19, composerDraft: "unsent", quickAnswers: false }),
  );
  const decoded = await readPersistedUiState(path);
  expect(decoded.composerDraft).toBe("unsent");
  expect("quickAnswers" in decoded).toBe(false);
  await writePersistedUiState(path, decoded);
  const written = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  expect(written.composerDraft).toBe("unsent");
  expect("quickAnswers" in written).toBe(false);
});

test("reads v15 ui-state without lastInteractedAt and writes v18", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-recency-")), "ui-state.json");
  await writeFile(path, JSON.stringify({ version: 15, composerDraft: "kept" }));
  const decoded = await readPersistedUiState(path);
  expect(decoded.version).toBe(15);
  expect(decoded.lastInteractedAtBySession).toBeUndefined();
  await writePersistedUiState(path, {
    composerDraft: "kept",
    lastInteractedAtBySession: { "ws:sess": "2026-09-21T12:00:00.000Z" },
  });
  const written = JSON.parse(await readFile(path, "utf8")) as {
    version: number;
    lastInteractedAtBySession: Record<string, string>;
  };
  expect(written.version).toBe(19);
  expect(written.lastInteractedAtBySession).toEqual({ "ws:sess": "2026-09-21T12:00:00.000Z" });
});

test("reads v16 ui-state without threadGrouping and writes the saved choice as v18", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-grouping-")), "ui-state.json");
  await writeFile(path, JSON.stringify({ version: 16, composerDraft: "kept" }));
  const decoded = await readPersistedUiState(path);
  expect(decoded.version).toBe(16);
  expect(decoded.threadGrouping).toBeUndefined();
  await writePersistedUiState(path, {
    composerDraft: "kept",
    threadGrouping: "workspace",
  });
  const written = JSON.parse(await readFile(path, "utf8")) as {
    version: number;
    threadGrouping: string;
  };
  expect(written.version).toBe(19);
  expect(written.threadGrouping).toBe("workspace");
});

test("extension flag defaults and per-thread flags round-trip through ui-state", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-flags-")), "ui-state.json");
  await writePersistedUiState(path, {
    extensionFlagsByWorkspace: { ws: { plan: true, "dry-run": false, env: "" } },
    extensionFlagsBySession: { "ws:sess": { plan: true }, "ws:empty": {} },
  });
  const decoded = await readPersistedUiState(path);
  expect(decoded.extensionFlagsByWorkspace).toEqual({
    ws: { plan: true, "dry-run": false, env: "" },
  });
  expect(decoded.extensionFlagsBySession).toEqual({ "ws:sess": { plan: true } });
});

test("app-owned flags saved in workspace defaults are dropped on read, but kept for a thread", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-owned-")), "ui-state.json");
  await writePersistedUiState(path, {
    extensionFlagsByWorkspace: {
      ws: { "pi-gui-parent-session": "abc", env: "staging" },
      only: { "pi-gui-parent-session": "abc" },
    },
    extensionFlagsBySession: { "ws:sess": { "pi-gui-parent-session": "abc" } },
  });
  const decoded = await readPersistedUiState(path);
  expect(decoded.extensionFlagsByWorkspace).toEqual({ ws: { env: "staging" } });
  expect(decoded.extensionFlagsBySession).toEqual({
    "ws:sess": { "pi-gui-parent-session": "abc" },
  });
});

test("a thread's saved Plan flag is dropped on read", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-plan-")), "ui-state.json");
  await writePersistedUiState(path, {
    extensionFlagsBySession: {
      "ws:sess": { "pi-gui-task-kind": "plan", "pi-gui-parent-session": "abc" },
      "ws:only": { "pi-gui-task-kind": "plan" },
    },
  });
  const decoded = await readPersistedUiState(path);
  expect(decoded.extensionFlagsBySession).toEqual({
    "ws:sess": { "pi-gui-parent-session": "abc" },
  });
});

test("reads ui-state without folded folders and writes the collapsed ids", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-collapsed-")), "ui-state.json");
  await writeFile(path, JSON.stringify({ version: 15, composerDraft: "kept" }));
  expect((await readPersistedUiState(path)).collapsedWorkspaceIds).toBeUndefined();
  await writePersistedUiState(path, { composerDraft: "kept", collapsedWorkspaceIds: ["alpha"] });
  const written = JSON.parse(await readFile(path, "utf8")) as {
    version: number;
    collapsedWorkspaceIds: readonly string[];
  };
  expect(written.version).toBe(19);
  expect(written.collapsedWorkspaceIds).toEqual(["alpha"]);
  expect((await readPersistedUiState(path)).collapsedWorkspaceIds).toEqual(["alpha"]);
});

test("backup recovery retains damaged bytes and the good backup", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ui-state-backup-"));
  const path = join(dir, "ui-state.json");
  const good = JSON.stringify({ version: 15, composerDraft: "retained draft" });
  await writeFile(`${path}.bak`, good);
  await writeFile(path, "{damaged");
  expect((await readPersistedUiState(path)).composerDraft).toBe("retained draft");
  await writePersistedUiState(path, { composerDraft: "retained draft" });
  expect(await readFile(`${path}.bak`, "utf8")).toBe(good);
  const preserved = (await readdir(dir)).filter((name) =>
    name.startsWith("ui-state.json.corrupt."),
  );
  expect(preserved).toHaveLength(1);
  expect(await readFile(join(dir, preserved[0]!), "utf8")).toBe("{damaged");
});

test("unrecoverable syntax errors cannot be overwritten", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-broken-")), "ui-state.json");
  await writeFile(path, "{damaged");
  await expect(readPersistedUiState(path)).rejects.toThrow(/original data was retained/);
  await expect(writePersistedUiState(path, {})).rejects.toThrow(/Cannot overwrite/);
  expect(await readFile(path, "utf8")).toBe("{damaged");
});

test("attachment owner rejects malformed entries before read, replacement or pruning", async () => {
  const dir = await mkdtemp(join(tmpdir(), "attachment-validation-"));
  const store = new AttachmentStore(dir);
  const valid = {
    id: "one",
    kind: "image" as const,
    name: "image.png",
    mimeType: "image/png",
    data: "eA==",
  };
  await store.write("session", [valid]);
  const path = join(dir, "attachments", "session.json");
  const original = JSON.stringify([valid, null]);
  await writeFile(path, original);
  await expect(store.read("session")).rejects.toThrow(/Invalid saved attachment/);
  await expect(store.write("session", [])).rejects.toThrow(/Invalid saved attachment/);
  await expect(store.remove("session")).rejects.toThrow(/Invalid saved attachment/);
  expect(await readFile(path, "utf8")).toBe(original);
  await writeFile(
    path,
    JSON.stringify([
      { id: valid.id, name: valid.name, mimeType: valid.mimeType, data: valid.data },
    ]),
  );
  expect(await store.read("session")).toEqual([valid]);
});

test("a write that drops an image leaves it in no file", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "attachment-drop-"));
  const store = new AttachmentStore(userDataDir);
  const image = (id: string) => ({
    id,
    kind: "image" as const,
    name: `${id}.png`,
    mimeType: "image/png",
    data: `data-of-${id}`,
  });
  await store.write("ws:s", [image("gone"), image("kept")]);
  await store.write("ws:s", [image("gone"), image("kept")]);
  await store.write("ws:s", [image("kept")]);

  const directory = join(userDataDir, "attachments");
  for (const file of await readdir(directory)) {
    expect(await readFile(join(directory, file), "utf8"), file).not.toContain("data-of-gone");
  }
  expect(await store.read("ws:s")).toEqual([image("kept")]);
});

test("a removal while the first save runs leaves no file", async () => {
  const userDataDir = await mkdtemp(join(tmpdir(), "attachment-remove-"));
  const store = new AttachmentStore(userDataDir);
  const image = {
    id: "i1",
    kind: "image" as const,
    name: "a.png",
    mimeType: "image/png",
    data: "AA==",
  };
  const save = store.write("ws:s", [image]);
  const listed = await store.listKeys();
  await Promise.all([save, store.remove("ws:s")]);

  expect(listed).toEqual(["ws:s"]);
  expect(await readdir(join(userDataDir, "attachments"))).toEqual([]);
});

test("unknown attachment fields survive rejected replacement and pruning", async () => {
  const dir = await mkdtemp(join(tmpdir(), "attachment-unknown-"));
  const store = new AttachmentStore(dir);
  await store.write("session", []);
  const path = join(dir, "attachments", "session.json");
  const original = JSON.stringify([
    { id: "one", name: "image.png", mimeType: "image/png", data: "eA==", futureData: "retain" },
  ]);
  await writeFile(path, original);
  await expect(store.read("session")).rejects.toThrow(/unsupported field/);
  await expect(store.write("session", [])).rejects.toThrow(/unsupported field/);
  await expect(store.remove("session")).rejects.toThrow(/unsupported field/);
  expect(await readFile(path, "utf8")).toBe(original);
});

test("ui-state is compact and later writes do not read the saved file", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "ui-state-compact-")), "ui-state.json");
  await writeFile(path, JSON.stringify({ version: 19, composerDraft: "zero" }));
  const original = fsp.readFile;
  let reads = 0;
  (fsp as { readFile: unknown }).readFile = (file: unknown, ...rest: unknown[]) => {
    if (String(file) === path || String(file) === `${path}.bak`) reads += 1;
    return (original as (...args: unknown[]) => Promise<unknown>)(file, ...rest);
  };
  syncBuiltinESMExports();
  let firstReads: number;
  let laterReads: number;
  try {
    await writePersistedUiState(path, { composerDraft: "first" });
    firstReads = reads;
    await writePersistedUiState(path, { composerDraft: "second" });
    await writePersistedUiState(path, { composerDraft: "third" });
    laterReads = reads - firstReads;
  } finally {
    (fsp as { readFile: unknown }).readFile = original;
    syncBuiltinESMExports();
  }
  expect(firstReads).toBeGreaterThanOrEqual(1);
  expect(laterReads).toBe(0);
  const text = await readFile(path, "utf8");
  expect(text.endsWith("\n")).toBe(true);
  expect(text.slice(0, -1)).not.toContain("\n");
  const parsed = JSON.parse(text) as { version: number; composerDraft: string };
  expect(parsed.version).toBe(19);
  expect(parsed.composerDraft).toBe("third");
});

test("a saved notice marker without an id loads with an id", async () => {
  const { decodePersistedOrchestrationChild } =
    await import("../../electron/persistence/app-store-persistence");
  const saved = {
    id: "child-1",
    parentWorkspaceId: "ws",
    parentSessionId: "lead",
    childWorkspaceId: "ws",
    childSessionId: "worker",
    title: "Worker",
    goal: "g",
    status: "running",
    latestTranscript: "",
    transcript: [],
    evidence: [],
    noticeDue: { requestedAt: "2026-12-24T00:00:00.000Z", runSeen: false },
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
  };
  const decoded = decodePersistedOrchestrationChild(saved, "child-1");
  expect(decoded.noticeDue?.id).toEqual(expect.any(String));
  expect(decoded.noticeDue?.id).not.toBe("");
  expect(decoded.noticeDue?.requestedAt).toBe("2026-12-24T00:00:00.000Z");
  const withId = { ...saved, noticeDue: { ...saved.noticeDue, id: "request-1" } };
  expect(decodePersistedOrchestrationChild(withId, "child-1").noticeDue?.id).toBe("request-1");
});
