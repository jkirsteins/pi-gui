import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createJiti } from "jiti";
import { windowCore } from "../../contracts/client-core";
import { createEmptyDesktopAppState, type ComposerAttachment } from "../../contracts/desktop-state";
import type { PersistedUiState } from "../../electron/persistence/app-store-persistence";
import type { UnsentMessage } from "../../electron/conversation/unsent-messages";

// jiti, because these modules load the ESM driver package. Uncached, so later specs do not get its copies.
const load = <T>(path: string) =>
  createJiti(__filename, {
    moduleCache: false,
    alias: { electron: join(__dirname, "../fixtures/electron-images.cjs") },
  }).import(join(__dirname, "../../electron", path)) as Promise<T>;

const ref = { workspaceId: "w", sessionId: "s" };
const key = "w:s";
const image = (id: string, data = "AA=="): ComposerAttachment => ({
  id,
  kind: "image",
  name: `${id}.png`,
  mimeType: "image/png",
  data,
});

interface Queued {
  readonly id: string;
  readonly text: string;
  readonly attachments: readonly ComposerAttachment[];
}

interface Store {
  sessionState: {
    unsentMessagesBySession: Map<string, readonly UnsentMessage[]>;
    composerAttachmentsBySession: Map<string, readonly ComposerAttachment[]>;
    composerDraftsBySession: Map<string, string>;
    queuedComposerMessagesBySession: Map<string, readonly Queued[]>;
  };
  persistUiState(): Promise<void>;
  persistComposerAttachments(
    key: string,
    attachments: readonly ComposerAttachment[],
  ): Promise<void>;
  restoreUnsentMessages(saved: object): Promise<string[]>;
  saveWithoutSentMessages(keys: readonly string[]): Promise<void>;
  unsentMessageTaken(sessionRef: typeof ref, messageId: string): Promise<void>;
  saveUnsentBeforeSend(key: string, withImages: boolean): Promise<void>;
  handBackQueue(sessionRef: typeof ref): Promise<void>;
  uiStatePayload(): PersistedUiState;
  pruneOrphanedAttachmentFiles(activeKeys: ReadonlySet<string>): Promise<void>;
  readonly attachmentStore: { read(key: string): Promise<unknown> };
  state: { readonly workspaces: readonly unknown[] };
}

/** Starts the real store's parts over a profile folder; each call is the app after a kill. */
async function profile() {
  const dir = await mkdtemp(join(tmpdir(), "unsent-"));
  const uiState = join(dir, "ui-state.json");
  const { DesktopAppStore } = await load<{ DesktopAppStore: { prototype: object } }>(
    "application/app-store.ts",
  );
  const { AttachmentStore } = await load<{ AttachmentStore: new (dir: string) => object }>(
    "persistence/attachment-store.ts",
  );
  const { writePersistedUiState } = await load<{
    writePersistedUiState: (path: string, state: object) => Promise<void>;
  }>("persistence/ui-state-file.ts");
  const { readPersistedUiState } = await load<{
    readPersistedUiState: (path: string) => Promise<PersistedUiState>;
  }>("persistence/app-store-persistence.ts");
  const { toSavedUnsent } = await load<{
    toSavedUnsent: (unsent: object, composer: object) => object | undefined;
  }>("conversation/unsent-messages.ts");

  const start = async (options: { sessionFile?: () => Promise<string | undefined> } = {}) => {
    const sessionState = {
      unsentMessagesBySession: new Map(),
      composerAttachmentsBySession: new Map(),
      composerDraftsBySession: new Map(),
      queuedComposerMessagesBySession: new Map(),
      startedQueuedMessagesBySession: new Map(),
      heldThreadMessagesBySession: new Map(),
      queuedComposerEditsBySession: new Map(),
      endedComposerEditsBySession: new Map(),
    };
    const save = () =>
      writePersistedUiState(uiState, {
        version: 19,
        unsentMessagesBySession: toSavedUnsent(
          sessionState.unsentMessagesBySession,
          sessionState.composerAttachmentsBySession,
        ),
      });
    const store = Object.assign(Object.create(DesktopAppStore.prototype) as Store, {
      sessionState,
      attachmentStore: new AttachmentStore(dir),
      composerAttachmentsRead: new Set(),
      savesBeforeQuit: new Set(),
      threadPauses: { queueChanged: () => undefined },
      uiStatePersistence: { flushNow: save, requestSave: () => undefined },
      catalogStore: {
        sessions: { listSessions: async () => ({ sessions: [{ sessionRef: ref }] }) },
        getSessionFile: options.sessionFile ?? (async () => undefined),
      },
      getQueuedComposerMessages: (): unknown =>
        sessionState.queuedComposerMessagesBySession.get(key) ?? [],
      setComposerDraftForSession: (_ref: typeof ref, draft: string) =>
        void sessionState.composerDraftsBySession.set(key, draft),
      emit: () => undefined,
      state: { workspaces: [{ id: ref.workspaceId, sessions: [{ id: ref.sessionId }] }] },
    });
    const saved = (await readPersistedUiState(uiState)).unsentMessagesBySession ?? {};
    await store.saveWithoutSentMessages(await store.restoreUnsentMessages(saved));
    return store;
  };
  const files = async () => {
    const folder = join(dir, "attachments");
    const names = await readdir(folder);
    return (await Promise.all(names.map((name) => readFile(join(folder, name), "utf8")))).join();
  };
  return { dir, start, files };
}

test("a send waits for the first save, and a disk that fails or hangs does not stop it", async () => {
  const { start } = await profile();
  const store = await start();
  const saves = {
    works: () => new Promise<void>((resolve) => setTimeout(resolve, 300)),
    fails: () => Promise.reject(new Error("disk full")),
    hangs: () => new Promise<void>(() => undefined),
  };
  const waited = async (save: () => Promise<void>) => {
    Object.assign(store, { uiStatePersistence: { flushNow: save } });
    const from = performance.now();
    await store.saveUnsentBeforeSend(key, false);
    return performance.now() - from;
  };
  expect(await waited(saves.works)).toBeGreaterThan(290);
  await waited(saves.fails);
  expect(await waited(saves.hangs)).toBeGreaterThan(1_900);
});

test("a send with an image waits for its image file", async () => {
  const { start, files } = await profile();
  const store = await start();
  store.sessionState.unsentMessagesBySession.set(key, [
    { id: "m", text: "look", attachments: [image("sent-image")] },
  ]);
  await store.saveUnsentBeforeSend(key, true);
  expect(await files()).toContain("sent-image");
});

test("failed messages keep their images after a start, however large they are together", async () => {
  const { start } = await profile();
  const store = await start();
  const large = "a".repeat(4 * Math.ceil((8 * 1024 * 1024) / 3));
  store.sessionState.unsentMessagesBySession.set(
    key,
    [1, 2, 3, 4].map((n) => ({
      id: `m${n}`,
      text: `text ${n}`,
      reason: "refused",
      attachments: [image(`i${n}`, large)],
    })),
  );
  await store.persistComposerAttachments(key, []);
  await store.persistUiState();

  const after = (await start()).sessionState.unsentMessagesBySession.get(key)!;
  expect(after.map((message) => message.attachments.length)).toEqual([1, 1, 1, 1]);
});

test("a start removes the image of a write that a kill cut off", async () => {
  const { dir, start, files } = await profile();
  const store = await start();
  await store.persistComposerAttachments(key, [image("draft-image")]);
  await writeFile(join(dir, "attachments", "w.json.1.x.tmp"), '[{"id":"cut-image"');
  await start();
  expect(await files()).toContain("draft-image");
  expect(await files()).not.toContain("cut-image");
});

test("a save just after a send took the draft has its text in no draft", async () => {
  const { start } = await profile();
  const store = await start();
  const { composerDraftsBySession: drafts } = store.sessionState;
  Object.assign(store.sessionState, {
    extensionFlagsBySession: new Map(),
    lastViewedAtBySession: new Map(),
    lastInteractedAtBySession: new Map(),
    pinnedAtBySession: new Map(),
    pinnedSessionOrder: [],
  });
  Object.assign(store, {
    // The shown state still has the text: it changes with the next emit.
    state: {
      ...createEmptyDesktopAppState(),
      selectedWorkspaceId: "w",
      selectedSessionId: "s",
      composerDraft: "sent text",
    },
    taskWorkbenchTemplatesBySession: new Map(),
    extensionCommandCompatibilityByWorkspace: new Map(),
    extensionFlagsByWorkspace: new Map(),
    disabledBuiltinExtensions: new Set(),
    bundledMcpServerSwitches: new Map(),
  });
  expect(JSON.stringify(store.uiStatePayload())).not.toContain("sent text");
  drafts.set(key, "newer text");
  expect(store.uiStatePayload()).toMatchObject({
    composerDraft: "newer text",
    composerDraftsBySession: { [key]: "newer text" },
  });
});

for (const cut of ["before the images are dropped", "before the old copy is dropped"]) {
  test(`a kill ${cut} leaves a sent image in neither the composer nor a file`, async () => {
    const { start, files } = await profile();
    const store = await start();
    store.sessionState.unsentMessagesBySession.set(key, [
      { id: "m", text: "sent", attachments: [image("sent-image")] },
    ]);
    await store.persistComposerAttachments(key, [image("draft-image")]);
    store.sessionState.composerAttachmentsBySession.set(key, [image("draft-image")]);
    await store.persistUiState();
    const drop = store.persistComposerAttachments.bind(store);
    let reached!: () => void;
    const atCut = new Promise<void>((resolve) => {
      reached = resolve;
    });
    store.persistComposerAttachments = async (...args) => {
      if (cut === "before the old copy is dropped") {
        const { writeFile, copyFile } = await import("node:fs/promises");
        const folder = join(
          (store as unknown as { attachmentStore: { rootDir: string } }).attachmentStore.rootDir,
        );
        const file = join(folder, `${encodeURIComponent(key)}.json`);
        await copyFile(file, `${file}.bak`);
        await writeFile(file, JSON.stringify([image("draft-image")]));
      }
      reached();
      await new Promise(() => undefined);
      return drop(...args);
    };
    // Never settles: the app dies at the cut.
    store.unsentMessageTaken(ref, "m").catch(() => undefined);
    await atCut;

    const after = await start();
    expect(after.sessionState.composerAttachmentsBySession.get(key)).toMatchObject([
      { id: "draft-image" },
    ]);
    expect(after.sessionState.unsentMessagesBySession.get(key) ?? []).toEqual([]);
    expect(await files()).not.toContain("sent-image");
  });
}

test("a message whose image was not saved says so after a start and offers no Retry", async () => {
  const { start } = await profile();
  const store = await start();
  store.sessionState.unsentMessagesBySession.set(key, [
    { id: "m", text: "look", attachments: [image("never-saved")] },
  ]);
  await store.persistUiState();
  for (let starts = 0; starts < 2; starts += 1) {
    expect((await start()).sessionState.unsentMessagesBySession.get(key)).toMatchObject([
      {
        text: "look",
        lost: true,
        reason: "The app closed before the message was sent. The attachments are gone.",
      },
    ]);
  }
  const { hostMessages } = await load<{ hostMessages: (snapshot: object) => string }>(
    "../src/features/conversation/hooks/use-timeline-rows.ts",
  );
  const failedMessages = (await start()).sessionState.unsentMessagesBySession.get(key);
  const rows = windowCore.messageRows(
    "w",
    "s",
    hostMessages({ queuedComposerMessages: [], failedMessages }),
  );
  expect(rows).toMatchObject([{ id: "m", status: [{ actions: [{ kind: "edit" }] }] }]);
});

test("an image that went back to the composer stays there after a kill", async () => {
  const { start } = await profile();
  const store = await start();
  store.sessionState.unsentMessagesBySession.set(key, [
    { id: "m", text: "", taken: true, attachments: [image("back")] },
  ]);
  store.sessionState.composerAttachmentsBySession.set(key, [image("back")]);
  await store.persistComposerAttachments(key, [image("back")]);
  await store.persistUiState();
  expect((await start()).sessionState.composerAttachmentsBySession.get(key)).toMatchObject([
    { id: "back" },
  ]);
});

test("a lost process gives its queue back once and leaves the next queue alone", async () => {
  const { start } = await profile();
  let read!: () => void;
  const reading = new Promise<void>((resolve) => {
    read = resolve;
  });
  const store = await start({
    sessionFile: async () => {
      await reading;
      return undefined;
    },
  });
  const queue = store.sessionState.queuedComposerMessagesBySession;
  queue.set(key, [{ id: "old", text: "old text", attachments: [image("old-image")] }]);
  const handed = store.handBackQueue(ref);
  const next = [{ id: "new", text: "new text", attachments: [] }];
  queue.set(key, next);
  read();
  await handed;
  expect(queue.get(key)).toEqual(next);
  expect(store.sessionState.composerDraftsBySession.get(key)).toBe("old text");
  expect(store.sessionState.composerAttachmentsBySession.get(key)).toMatchObject([
    { id: "old-image" },
  ]);
});

for (const [name, workspaces] of [
  ["project", []],
  ["thread", [{ id: ref.workspaceId, sessions: [] }]],
] as const) {
  test(`a lost process leaves nothing of a ${name} removed while its session file is read`, async () => {
    let read!: () => void;
    const reading = new Promise<void>((resolve) => {
      read = resolve;
    });
    const { start } = await profile();
    const store = await start({
      sessionFile: async () => {
        await reading;
        return undefined;
      },
    });
    const { sessionState } = store;
    sessionState.queuedComposerMessagesBySession.set(key, [
      { id: "old", text: "old text", attachments: [image("old-image")] },
    ]);
    const handed = store.handBackQueue(ref);
    store.state = { workspaces };
    await store.pruneOrphanedAttachmentFiles(new Set());
    read();
    await handed;
    expect(sessionState.composerDraftsBySession.get(key)).toBeUndefined();
    expect(sessionState.composerAttachmentsBySession.get(key)).toBeUndefined();
    expect(await store.attachmentStore.read(key)).toBeUndefined();
  });
}
