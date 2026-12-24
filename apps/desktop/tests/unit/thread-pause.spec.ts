import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionQueuedMessage } from "@pi-gui/session-driver";
import type { QueuedComposerMessage } from "../../contracts/desktop-state";
import type { WorkflowRecord } from "../../contracts/workflows";
import { createWorkflowOwner } from "../../electron/workflows/app-store-workflows";
import { fakeHost, makeRepo, node, record } from "../helpers/workflow-runner-fixture";
import {
  CUT_NOTE,
  DISK_NOTE,
  RESUMED_NOTE,
  ThreadPauseOwner,
  type ThreadPauseHost,
} from "../../electron/thread-pause/pause-owner";
import { ThreadPauseStore } from "../../electron/thread-pause/pause-store";
import {
  isTopLevel,
  pauseRootOf,
  pauseTreeOf,
  type PauseTopology,
  type ThreadRef,
} from "../../electron/thread-pause/pause-tree";

const ref = (sessionId: string): ThreadRef => ({ workspaceId: "w", sessionId });
const key = (thread: ThreadRef) => `${thread.workspaceId}:${thread.sessionId}`;
const ids = (refs: readonly ThreadRef[]) => refs.map((entry) => entry.sessionId);

function message(id: string, text: string, extra: Partial<QueuedComposerMessage> = {}) {
  return {
    id,
    mode: "followUp" as const,
    text,
    attachments: [],
    createdAt: "2026-12-14T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
    ...extra,
  } satisfies QueuedComposerMessage;
}

function link(parent: string, child: string) {
  return {
    parentWorkspaceId: "w",
    parentSessionId: parent,
    childWorkspaceId: "w",
    childSessionId: child,
  };
}

class FakeHost implements ThreadPauseHost {
  topologyValue: PauseTopology = { childLinks: [], workflows: [] };
  readonly running = new Set<string>();
  readonly queues = new Map<string, readonly QueuedComposerMessage[]>();
  readonly held = new Map<string, readonly SessionQueuedMessage[]>();
  readonly requested: string[] = [];
  readonly stopped: { id: string; queueBefore: number; queueAfter: number }[] = [];
  readonly resumed: { id: string; text: string }[] = [];
  readonly prepared: string[] = [];
  readonly failResume = new Map<string, Error>();
  prepareHold: Promise<void> | undefined;
  resumeHold: Promise<void> | undefined;
  onResumeAfterPause: ((thread: ThreadRef) => void) | undefined;
  /** prepare and resume calls in the order they happened. */
  readonly events: string[] = [];
  changes = 0;
  topology: () => PauseTopology = () => this.topologyValue;
  runningThreads() {
    return [...this.running].map((entry) => ref(entry.slice(entry.indexOf(":") + 1)));
  }
  isRunning(thread: ThreadRef) {
    return this.running.has(key(thread));
  }
  queueOf(thread: ThreadRef) {
    return this.queues.get(key(thread)) ?? [];
  }
  heldThreadMessagesOf(thread: ThreadRef) {
    return this.held.get(key(thread)) ?? [];
  }
  requestPause(thread: ThreadRef) {
    this.requested.push(thread.sessionId);
    return Promise.resolve();
  }
  stopRun(thread: ThreadRef) {
    const before = this.queueOf(thread).length;
    this.running.delete(key(thread));
    this.stopped.push({
      id: thread.sessionId,
      queueBefore: before,
      queueAfter: this.queueOf(thread).length,
    });
    return Promise.resolve();
  }
  prepareSession(thread: ThreadRef) {
    this.prepared.push(thread.sessionId);
    this.events.push(`prepare:${thread.sessionId}`);
    return this.prepareHold ?? Promise.resolve();
  }
  resumeAfterPause(thread: ThreadRef, note: { customType: string; text: string }) {
    this.onResumeAfterPause?.(thread);
    const failure = this.failResume.get(thread.sessionId);
    if (failure) return Promise.reject(failure);
    this.resumed.push({ id: thread.sessionId, text: note.text });
    this.events.push(`resume:${thread.sessionId}`);
    return this.resumeHold ?? Promise.resolve();
  }
  changed() {
    this.changes += 1;
  }
}

async function userDataDir() {
  return mkdtemp(join(tmpdir(), "pi-gui-thread-pause-unit-"));
}

const savedTrees = async (dir: string) =>
  JSON.parse(await readFile(join(dir, "thread-pauses.json"), "utf8")) as {
    trees: { threads: { sessionId: string; cut: boolean }[] }[];
  };

test("a pausing tree records which runs to continue and how", async () => {
  // Pause asks the running steps to end before it waits for any save.
  {
    const slowDir = await userDataDir();
    const slow = new FakeHost();
    slow.topologyValue = { childLinks: [link("R1", "X1"), link("R2", "X2")], workflows: [] };
    for (const name of ["R1", "R2"]) slow.running.add(key(ref(name)));
    const slowStore = new ThreadPauseStore(slowDir);
    const originalSave = slowStore.saveTrees.bind(slowStore);
    let releaseWrite!: () => void;
    const writeHeld = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    slowStore.saveTrees = async (trees) => {
      await writeHeld;
      return originalSave(trees);
    };
    const slowOwner = new ThreadPauseOwner(slow, slowStore);
    await slowOwner.load();
    const pausing = slowOwner.pauseAll();
    expect([...slow.requested].sort()).toEqual(["R1", "R2"]);
    releaseWrite();
    await pausing;
  }

  // The queue write starts with the pause, not after the tree write.
  {
    const startDir = await userDataDir();
    const startHost = new FakeHost();
    startHost.topologyValue = { childLinks: [link("R", "X")], workflows: [] };
    startHost.running.add(key(ref("R")));
    startHost.queues.set(key(ref("R")), [message("q1", "queued R")]);
    const startStore = new ThreadPauseStore(startDir);
    const queueKeys: string[] = [];
    const originalWrite = startStore.writeQueue.bind(startStore);
    startStore.writeQueue = (queueKey, messages) => {
      queueKeys.push(queueKey);
      return originalWrite(queueKey, messages);
    };
    const startOwner = new ThreadPauseOwner(startHost, startStore);
    await startOwner.load();
    const starting = startOwner.pause(ref("R"));
    expect(queueKeys).toEqual([key(ref("R"))]);
    await starting;
  }

  // A failed tree write rejects the pause and is tried again at the flush.
  {
    const failDir = await userDataDir();
    const failHost = new FakeHost();
    failHost.topologyValue = { childLinks: [link("R", "X")], workflows: [] };
    failHost.running.add(key(ref("R")));
    failHost.queues.set(key(ref("R")), [message("q1", "queued R")]);
    const failStore = new ThreadPauseStore(failDir);
    const originalSave = failStore.saveTrees.bind(failStore);
    let saveCalls = 0;
    failStore.saveTrees = (trees) => {
      saveCalls += 1;
      return saveCalls === 1 ? Promise.reject(new Error("disk full")) : originalSave(trees);
    };
    const failOwner = new ThreadPauseOwner(failHost, failStore);
    await failOwner.load();
    await expect(failOwner.pause(ref("R"))).rejects.toThrow(
      /The paused threads could not be saved: disk full/,
    );
    expect(failHost.requested).toContain("R");
    const queueFile = join(
      failDir,
      "thread-pause-queues",
      `${encodeURIComponent(key(ref("R")))}.json`,
    );
    expect((await readFile(queueFile, "utf8")).length).toBeGreaterThan(0);
    await failOwner.flush();
    expect((await new ThreadPauseStore(failDir).load()).trees.map((tree) => tree.root)).toEqual([
      ref("R"),
    ]);
  }

  const dir = await userDataDir();
  const host = new FakeHost();
  const names = ["T1", "T2", "T3", "T4", "T5"];
  host.topologyValue = {
    childLinks: [...names, "T6"].map((name) => link("R", name)),
    workflows: [],
  };
  for (const name of names) {
    host.running.add(key(ref(name)));
    host.queues.set(key(ref(name)), [message(`m-${name}`, `queued ${name}`)]);
  }
  const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
  await owner.load();

  await owner.pause(ref("R"));
  expect([...host.requested].sort()).toEqual(names);
  expect(owner.viewOf(ref("R"))?.state).toBe("pausing");

  host.running.delete(key(ref("T1")));
  owner.runEnded(ref("T1"), { endedByPause: true });
  host.running.delete(key(ref("T2")));
  owner.runEnded(ref("T2"), { endedByPause: false });
  host.running.delete(key(ref("T4")));
  owner.processLost([ref("T4")]);

  await owner.stopNow(ref("R"));
  expect(host.stopped.map((entry) => entry.id).sort()).toEqual(["T3", "T5"]);
  expect(host.stopped.every((entry) => entry.queueBefore === 1 && entry.queueAfter === 1)).toBe(
    true,
  );
  for (const name of ["T3", "T5"]) expect(host.queueOf(ref(name))).toHaveLength(1);

  host.requested.length = 0;
  host.running.add(key(ref("T6")));
  owner.runStarted(ref("T6"));
  expect(host.requested).toEqual(["T6"]);
  expect(owner.viewOf(ref("R"))?.state).toBe("pausing");

  host.running.delete(key(ref("T6")));
  owner.runEnded(ref("T6"), { endedByPause: true });
  expect(owner.viewOf(ref("R"))?.state).toBe("paused");
  await owner.flush();
  const saved = (await savedTrees(dir)).trees[0]!.threads;
  expect(Object.fromEntries(saved.map((thread) => [thread.sessionId, thread.cut]))).toEqual({
    T1: false,
    T3: true,
    T4: true,
    T5: true,
    T6: false,
  });

  // A file saved while T1 still ran gives a paused tree with T1 cut off.
  const dir2 = await userDataDir();
  const host2 = new FakeHost();
  host2.topologyValue = { childLinks: [link("R", "T1")], workflows: [] };
  host2.running.add(key(ref("T1")));
  const first = new ThreadPauseOwner(host2, new ThreadPauseStore(dir2));
  await first.load();
  await first.pause(ref("R"));
  await first.flush();
  const host3 = new FakeHost();
  host3.topologyValue = host2.topologyValue;
  const second = new ThreadPauseOwner(host3, new ThreadPauseStore(dir2));
  await second.load();
  expect(second.viewOf(ref("R"))?.state).toBe("paused");
  await second.resume(ref("R"));
  expect(host3.resumed).toEqual([{ id: "T1", text: CUT_NOTE.text }]);
});

test("the pause file decodes strictly and is never overwritten when bad", async () => {
  const dir = await userDataDir();
  const tree = {
    root: ref("R"),
    pausedAt: "2026-12-14T10:00:00.000Z",
    threads: [{ ...ref("C"), cut: true }],
  };
  await new ThreadPauseStore(dir).saveTrees([tree]);
  const loaded = await new ThreadPauseStore(dir).load();
  expect(loaded.trees).toEqual([tree]);

  const path = join(dir, "thread-pauses.json");
  const bad = [
    JSON.stringify({ version: 1, trees: [{ ...tree, extra: true }] }),
    JSON.stringify({ version: 2, trees: [tree] }),
  ];
  for (const contents of bad) {
    await writeFile(path, contents);
    await expect(new ThreadPauseStore(dir).load()).rejects.toThrow(/thread-pauses\.json/);
    const host = new FakeHost();
    host.topologyValue = { childLinks: [link("R", "C")], workflows: [] };
    const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
    await expect(owner.load()).rejects.toThrow(/thread-pauses\.json/);
    await expect(owner.pause(ref("R"))).rejects.toThrow(/thread-pauses\.json could not be read/);
    expect(await readFile(path, "utf8")).toBe(contents);
  }
});

test("a saved queue keeps its attachments and is never overwritten when bad", async () => {
  const dir = await userDataDir();
  const tree = { root: ref("R"), pausedAt: "2026-12-14T10:00:00.000Z", threads: [] };
  const other = { root: ref("S"), pausedAt: "2026-12-14T10:00:00.000Z", threads: [] };
  const queue = [
    message("first-id", "first", {
      literal: true,
      attachments: [
        { id: "a1", kind: "image", name: "p.png", mimeType: "image/png", data: "AAAA" },
      ],
    }),
    message("second-id", "second", {
      mode: "steer",
      threadMessage: {
        id: "tm1",
        kind: "message",
        senderWorkspaceId: "w",
        senderSessionId: "B",
        project: "proj",
        title: "B",
      },
    }),
    message("third-id", "third", {
      mode: "steer",
      threadMessage: {
        id: "tm2",
        kind: "run-ended",
        status: "completed",
        appSender: { kind: "workflow", parentTask: "TASK-1" },
      },
    }),
  ];
  queue.push(message("phone-id", "from the phone", { sentFrom: "phone" }));
  const store = new ThreadPauseStore(dir);
  await store.saveTrees([tree, other]);
  await store.writeQueue(key(ref("R")), queue);
  const loaded = await new ThreadPauseStore(dir).load();
  expect(loaded.queues.get(key(ref("R")))).toEqual(queue);

  await store.writeQueue(key(ref("R")), []);
  expect((await new ThreadPauseStore(dir).load()).queues.has(key(ref("R")))).toBe(false);

  const queuePath = join(dir, "thread-pause-queues", `${encodeURIComponent(key(ref("R")))}.json`);
  const badContents = JSON.stringify({
    version: 1,
    messages: [{ ...queue[0], surprise: true }],
  });
  await writeFile(queuePath, badContents);
  const host = new FakeHost();
  host.topologyValue = { childLinks: [link("R", "C"), link("S", "D")], workflows: [] };
  const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
  const reloaded = await owner.load();
  expect(reloaded.trees).toHaveLength(2);
  await expect(owner.resume(ref("R"))).rejects.toThrow(
    new RegExp(`${encodeURIComponent(key(ref("R"))).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  );
  expect(await readFile(queuePath, "utf8")).toBe(badContents);
  expect(host.resumed).toEqual([]);

  // An idle member of a paused tree keeps its saved queue across a restart.
  {
    const idleDir = await userDataDir();
    const before = new FakeHost();
    before.topologyValue = { childLinks: [link("R", "C")], workflows: [] };
    before.running.add(key(ref("R")));
    before.queues.set(key(ref("C")), [message("idle-1", "to idle child")]);
    const first = new ThreadPauseOwner(before, new ThreadPauseStore(idleDir));
    await first.load();
    await first.pause(ref("R"));
    before.running.delete(key(ref("R")));
    first.runEnded(ref("R"), { endedByPause: true });
    await first.flush();

    const after = new FakeHost();
    after.topologyValue = before.topologyValue;
    const second = new ThreadPauseOwner(after, new ThreadPauseStore(idleDir));
    const restored = await second.load();
    expect(restored.queues.get(key(ref("C")))?.map((entry) => entry.text)).toEqual([
      "to idle child",
    ]);
    after.queues.set(key(ref("C")), restored.queues.get(key(ref("C")))!);
    await second.resume(ref("R"));
    expect(after.events.indexOf("prepare:C")).toBeGreaterThanOrEqual(0);
    expect(after.events.indexOf("prepare:C")).toBeLessThan(
      after.events.findIndex((entry) => entry.startsWith("resume:")) === -1
        ? Infinity
        : after.events.findIndex((entry) => entry.startsWith("resume:")),
    );
    expect((await new ThreadPauseStore(idleDir).load()).queues.has(key(ref("C")))).toBe(false);
  }

  // A thread message a Stop held for the next run is saved with the queue, once.
  {
    const heldDir = await userDataDir();
    const heldHost = new FakeHost();
    heldHost.topologyValue = { childLinks: [link("R", "T")], workflows: [] };
    heldHost.running.add(key(ref("R")));
    const threadDetails = (id: string) => ({
      id,
      kind: "message" as const,
      senderWorkspaceId: "w",
      senderSessionId: "B",
      project: "proj",
    });
    const stamp = "2026-12-14T10:00:00.000Z";
    heldHost.held.set(key(ref("T")), [
      {
        id: "fourth-id",
        mode: "steer",
        text: "fourth",
        threadMessage: threadDetails("tm4"),
        createdAt: stamp,
        updatedAt: stamp,
      },
    ]);
    heldHost.queues.set(key(ref("T")), [
      message("second-id", "second", { mode: "steer", threadMessage: threadDetails("tm1") }),
      message("third-id", "third"),
    ]);
    const heldOwner = new ThreadPauseOwner(heldHost, new ThreadPauseStore(heldDir));
    await heldOwner.load();
    await heldOwner.pause(ref("R"));
    await heldOwner.flush();
    const texts = async () =>
      (await new ThreadPauseStore(heldDir).load()).queues
        .get(key(ref("T")))
        ?.map((entry) => entry.text);
    expect(await texts()).toEqual(["fourth", "second", "third"]);
    // The same thread message in the held list and in the queue is saved once.
    heldHost.queues.set(key(ref("T")), [
      message("fourth-q", "fourth", { mode: "steer", threadMessage: threadDetails("tm4") }),
      message("third-id", "third"),
    ]);
    heldOwner.queueChanged(ref("T"));
    await heldOwner.flush();
    expect(await texts()).toEqual(["fourth", "third"]);
  }

  // The store's flush waits for writes queued while it waits.
  {
    const flushDir = await userDataDir();
    const flushStore = new ThreadPauseStore(flushDir);
    const flushing = flushStore.flush();
    flushStore.writeQueue(key(ref("R")), [message("m1", "late write")]).catch(() => undefined);
    await flushing;
    const lateFile = join(
      flushDir,
      "thread-pause-queues",
      `${encodeURIComponent(key(ref("R")))}.json`,
    );
    expect(await readFile(lateFile, "utf8")).toContain("late write");
  }

  // A failed queue write is tried again at the flush.
  {
    const retryDir = await userDataDir();
    const retryHost = new FakeHost();
    retryHost.topologyValue = { childLinks: [link("R", "C")], workflows: [] };
    retryHost.running.add(key(ref("R")));
    retryHost.queues.set(key(ref("C")), [message("r1", "retry me")]);
    const retryStore = new ThreadPauseStore(retryDir);
    const retryWrite = retryStore.writeQueue.bind(retryStore);
    let failed = false;
    retryStore.writeQueue = (queueKey, messages) => {
      if (queueKey === key(ref("C")) && !failed) {
        failed = true;
        return Promise.reject(new Error("disk full"));
      }
      return retryWrite(queueKey, messages);
    };
    const retryOwner = new ThreadPauseOwner(retryHost, retryStore);
    await retryOwner.load();
    await retryOwner.pause(ref("R"));
    await retryOwner.flush();
    const retryFile = join(
      retryDir,
      "thread-pause-queues",
      `${encodeURIComponent(key(ref("C")))}.json`,
    );
    expect(await readFile(retryFile, "utf8")).toContain("retry me");
  }

  // A queue file whose thread message details or sender mark the shared reader would not accept
  // is a queue error, and its bytes stay as they were.
  {
    const badDir = await userDataDir();
    const badHost = new FakeHost();
    const names = ["N1", "N2", "N3"];
    badHost.topologyValue = { childLinks: names.map((name) => link("R", name)), workflows: [] };
    const badStore = new ThreadPauseStore(badDir);
    await badStore.saveTrees([
      { root: ref("R"), pausedAt: "2026-12-14T10:00:00.000Z", threads: [] },
    ]);
    const bodies: Record<string, unknown> = {
      N1: message("b1", "no sender", { threadMessage: { id: "x1", kind: "message" } }),
      N2: message("b2", "one app sender id", {
        threadMessage: {
          id: "x2",
          kind: "message",
          senderWorkspaceId: "w",
          appSender: { kind: "pi-gui" },
        },
      }),
      N3: { ...message("b3", "laptop"), sentFrom: "laptop" },
    };
    const paths: Record<string, string> = {};
    const bytes: Record<string, string> = {};
    for (const name of names) {
      paths[name] = join(
        badDir,
        "thread-pause-queues",
        `${encodeURIComponent(key(ref(name)))}.json`,
      );
      await badStore.writeQueue(key(ref(name)), [message("ok", "ok")]);
      bytes[name] = JSON.stringify({ version: 1, messages: [bodies[name]] });
      await writeFile(paths[name]!, bytes[name]!);
    }
    const badOwner = new ThreadPauseOwner(badHost, new ThreadPauseStore(badDir));
    const badLoaded = await badOwner.load();
    for (const name of names) {
      expect(badLoaded.queueErrors.has(key(ref(name)))).toBe(true);
      expect(badLoaded.queues.has(key(ref(name)))).toBe(false);
    }
    await expect(badOwner.resume(ref("R"))).rejects.toThrow(/could not be read/);
    for (const name of names) expect(await readFile(paths[name]!, "utf8")).toBe(bytes[name]);
  }

  // A corrupt queue file is an error even when its backup is valid, and is never overwritten.
  {
    const badDir = await userDataDir();
    const bad = new FakeHost();
    bad.topologyValue = { childLinks: [link("R", "C")], workflows: [] };
    const store = new ThreadPauseStore(badDir);
    await store.saveTrees([{ root: ref("R"), pausedAt: "2026-12-14T10:00:00.000Z", threads: [] }]);
    await store.writeQueue(key(ref("R")), [message("old", "older")]);
    await store.writeQueue(key(ref("R")), [message("new", "newer")]);
    const primary = join(
      badDir,
      "thread-pause-queues",
      `${encodeURIComponent(key(ref("R")))}.json`,
    );
    const backupBefore = await readFile(`${primary}.bak`, "utf8");
    await writeFile(primary, "{truncated");
    const owner3 = new ThreadPauseOwner(bad, new ThreadPauseStore(badDir));
    const loaded = await owner3.load();
    expect(loaded.queueErrors.has(key(ref("R")))).toBe(true);
    await expect(owner3.resume(ref("R"))).rejects.toThrow(/could not be read/);
    await expect(owner3.resume(ref("R"))).rejects.toThrow(encodeURIComponent(key(ref("R"))));
    owner3.queueChanged(ref("R"));
    await owner3.flush();
    expect(await readFile(primary, "utf8")).toBe("{truncated");
    expect(await readFile(`${primary}.bak`, "utf8")).toBe(backupBefore);
  }

  // A corrupt queue file of a thread in no saved tree is never replaced when it is paused later.
  {
    const orphanDir = await userDataDir();
    const orphanStore = new ThreadPauseStore(orphanDir);
    await orphanStore.writeQueue(key(ref("R")), [message("m1", "correct backup")]);
    await orphanStore.writeQueue(key(ref("R")), [message("m2", "newer primary before corruption")]);
    const orphanPath = join(
      orphanDir,
      "thread-pause-queues",
      `${encodeURIComponent(key(ref("R")))}.json`,
    );
    const orphanBackup = await readFile(`${orphanPath}.bak`, "utf8");
    await writeFile(orphanPath, "{truncated");
    const orphanHost = new FakeHost();
    const orphanOwner = new ThreadPauseOwner(orphanHost, new ThreadPauseStore(orphanDir));
    const orphanLoaded = await orphanOwner.load();
    expect(orphanLoaded.queues.has(key(ref("R")))).toBe(false);
    orphanHost.running.add(key(ref("R")));
    orphanHost.queues.set(key(ref("R")), [message("m3", "new queue")]);
    await orphanOwner.pause(ref("R"));
    orphanOwner.queueChanged(ref("R"));
    await orphanOwner.flush();
    expect(await readFile(orphanPath, "utf8")).toBe("{truncated");
    expect(await readFile(`${orphanPath}.bak`, "utf8")).toBe(orphanBackup);
    await expect(
      new ThreadPauseStore(orphanDir).writeQueue(key(ref("R")), [message("m5", "direct")]),
    ).rejects.toThrow(/could not be read/);
    orphanHost.running.delete(key(ref("R")));
    orphanOwner.runEnded(ref("R"), { endedByPause: true });
    await expect(orphanOwner.resume(ref("R"))).rejects.toThrow(encodeURIComponent(key(ref("R"))));
  }

  // A Resume that fails for one thread keeps the tree and every queue.
  {
    const failDir = await userDataDir();
    const failing = new FakeHost();
    failing.topologyValue = { childLinks: [link("R", "C")], workflows: [] };
    for (const name of ["R", "C"]) {
      failing.running.add(key(ref(name)));
      failing.queues.set(key(ref(name)), [message(`m-${name}`, `queued ${name}`)]);
    }
    const owner2 = new ThreadPauseOwner(failing, new ThreadPauseStore(failDir));
    await owner2.load();
    await owner2.pause(ref("R"));
    for (const name of ["R", "C"]) {
      failing.running.delete(key(ref(name)));
      owner2.runEnded(ref(name), { endedByPause: true });
    }
    failing.failResume.set("C", new Error("pi-gui is quitting"));
    failing.requested.length = 0;
    await expect(owner2.resume(ref("R"))).rejects.toThrow("pi-gui is quitting");
    expect(failing.requested.at(-1)).toBe("R");
    await owner2.flush();
    const kept = await new ThreadPauseStore(failDir).load();
    expect(kept.trees).toHaveLength(1);
    expect(
      Object.fromEntries(kept.trees[0]!.threads.map((thread) => [thread.sessionId, thread.cut])),
    ).toEqual({ R: true, C: false });
    expect([...kept.queues.keys()].sort()).toEqual([key(ref("C")), key(ref("R"))]);
  }

  host.topologyValue = {
    childLinks: [...host.topologyValue.childLinks, link("U", "V")],
    workflows: [],
  };
  host.running.add(key(ref("V")));
  await owner.pause(ref("U"));
  expect(host.requested).toEqual(["V"]);
  host.running.delete(key(ref("V")));
  owner.runEnded(ref("V"), { endedByPause: true });
  await owner.resume(ref("U"));
  expect(host.resumed).toEqual([{ id: "V", text: RESUMED_NOTE.text }]);
});

test("a pause on a workflow thread covers its running leads and starts no new lead", async () => {
  const dir = await userDataDir();
  const { project } = makeRepo();
  const pauseHost = new FakeHost();
  pauseHost.running.add(key(ref("L")));
  pauseHost.running.add(key(ref("M")));
  let pauseOwner!: ThreadPauseOwner;
  const startedLeads: string[] = [];
  let saves = 0;
  const wf: WorkflowRecord = {
    ...record(
      [
        { ...node("TASK-1.1", 1), status: "running", lead: { ...ref("L"), path: project } },
        node("TASK-1.2", 2),
        node("TASK-1.3", 3),
      ],
      3,
    ),
    workspaceId: "w",
    sessionId: "W",
  };
  const fake = fakeHost([wf], project, {
    isPaused: (thread) => pauseOwner.isPaused(thread),
    saveWorkflows: async (next) => {
      fake.state.workflows = [...next];
      saves += 1;
      // The pause lands while the runner saves the start of the next lead.
      if (saves === 1) await pauseOwner.pause(ref("W"));
    },
    startLead: async () => {
      startedLeads.push(`lead-${startedLeads.length + 1}`);
      return { ref: ref(`lead-${startedLeads.length}`), path: project };
    },
  });
  pauseHost.topology = () => ({
    childLinks: [link("L", "M")],
    workflows: fake.state.workflows,
  });
  pauseOwner = new ThreadPauseOwner(pauseHost, new ThreadPauseStore(dir));
  await pauseOwner.load();
  const runner = createWorkflowOwner(fake.host);
  const topology = pauseHost.topology();

  expect(ids(pauseTreeOf(topology, ref("W")))).toEqual(["W", "L", "M"]);
  expect(pauseRootOf(topology, ref("L")).sessionId).toBe("W");
  expect(pauseRootOf(topology, ref("M")).sessionId).toBe("W");
  expect(isTopLevel(topology, ref("L"))).toBe(false);
  await expect(pauseOwner.pause(ref("L"))).rejects.toThrow(/top-level/);

  await runner.tick();
  expect(startedLeads).toEqual([]);
  expect(fake.state.workflows[0]!.nodes.find((entry) => entry.taskId === "TASK-1.2")!.status).toBe(
    "waiting",
  );
  expect([...pauseHost.requested].sort()).toEqual(["L", "M"]);
  expect(pauseOwner.viewOf(ref("L"))?.state).toBe("pausing");
  expect(pauseOwner.viewOf(ref("M"))?.state).toBe("pausing");

  await runner.tick();
  expect(startedLeads).toEqual([]);

  for (const name of ["L", "M"]) {
    pauseHost.running.delete(key(ref(name)));
    pauseOwner.runEnded(ref(name), { endedByPause: true });
  }
  expect(pauseOwner.viewOf(ref("L"))?.state).toBe("paused");
  expect(pauseOwner.viewOf(ref("M"))?.state).toBe("paused");

  await pauseOwner.resume(ref("W"));
  for (const name of ["L", "M"]) {
    expect(pauseHost.events.indexOf(`prepare:${name}`)).toBeGreaterThanOrEqual(0);
    expect(pauseHost.events.indexOf(`prepare:${name}`)).toBeLessThan(
      pauseHost.events.indexOf(`resume:${name}`),
    );
  }
  expect(pauseHost.resumed.map((entry) => entry.id).sort()).toEqual(["L", "M"]);
  expect(pauseHost.resumed.every((entry) => entry.text === RESUMED_NOTE.text)).toBe(true);
  expect(pauseOwner.isPaused(ref("W"))).toBe(false);

  await runner.tick();
  expect(startedLeads).toEqual(["lead-1", "lead-2"]);
  const nodes = fake.state.workflows[0]!.nodes;
  expect(nodes.find((entry) => entry.taskId === "TASK-1.2")!.lead?.sessionId).toBe("lead-1");
  expect(nodes.find((entry) => entry.taskId === "TASK-1.3")!.lead?.sessionId).toBe("lead-2");
});

test("idle threads of a paused tree show Paused at once and the top-level thread waits for all", async () => {
  const dir = await userDataDir();
  const host = new FakeHost();
  host.topologyValue = {
    childLinks: [link("R", "C1"), link("R", "C2"), link("C1", "G1")],
    workflows: [],
  };
  for (const name of ["R", "C1"]) host.running.add(key(ref(name)));
  const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
  await owner.load();
  await owner.pause(ref("R"));

  const state = (name: string) => owner.viewOf(ref(name))?.state;
  expect(["R", "C1", "C2", "G1"].map(state)).toEqual(["pausing", "pausing", "paused", "paused"]);
  for (const name of ["C1", "C2", "G1"]) {
    expect(owner.viewOf(ref(name))?.root?.sessionId).toBe("R");
  }
  expect(owner.pausedCount()).toBe(0);

  host.running.delete(key(ref("C1")));
  owner.runEnded(ref("C1"), { endedByPause: true });
  expect(["R", "C1"].map(state)).toEqual(["pausing", "paused"]);
  host.running.delete(key(ref("R")));
  owner.runEnded(ref("R"), { endedByPause: true });
  expect(["R", "C1", "C2", "G1"].map(state)).toEqual(["paused", "paused", "paused", "paused"]);
  expect(owner.pausedCount()).toBe(1);
  expect([...owner.projection().views.keys()].sort()).toEqual(
    ["R", "C1", "C2", "G1"].map((name) => key(ref(name))).sort(),
  );
  await owner.flush();

  // After a restart, the links decide who belongs, so a child added later is paused too.
  const again = new FakeHost();
  again.topologyValue = {
    childLinks: [link("R", "C1"), link("R", "C2"), link("C1", "G1")],
    workflows: [],
  };
  const reloaded = new ThreadPauseOwner(again, new ThreadPauseStore(dir));
  await reloaded.load();
  expect(["R", "C1", "C2", "G1"].map((name) => reloaded.viewOf(ref(name))?.state)).toEqual([
    "paused",
    "paused",
    "paused",
    "paused",
  ]);
  again.topologyValue = {
    childLinks: [...again.topologyValue.childLinks, link("C2", "G2")],
    workflows: [],
  };
  expect(reloaded.viewOf(ref("G2"))?.state).toBe("paused");

  await reloaded.resume(ref("R"));
  expect(again.resumed.map((entry) => entry.id).sort()).toEqual(["C1", "R"]);
  for (const name of ["R", "C1", "C2", "G1", "G2"]) {
    expect(reloaded.viewOf(ref(name))).toBeUndefined();
  }
});

test("a critical disk level stops every running tree and later continues only the trees it paused", async () => {
  const setup = async () => {
    const dir = await userDataDir();
    const host = new FakeHost();
    host.topologyValue = { childLinks: [link("A", "A1")], workflows: [] };
    for (const name of ["A", "A1", "B", "Q"]) host.running.add(key(ref(name)));
    host.queues.set(key(ref("A1")), [message("q1", "queued A1")]);
    const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
    await owner.load();
    // U is paused by the user while idle; Q was asked to pause while it runs.
    await owner.pause(ref("U"));
    await owner.pause(ref("Q"));
    host.requested.length = 0;
    await owner.setDiskCritical(true);
    return { dir, host, owner };
  };
  const causes = async (dir: string) =>
    Object.fromEntries(
      (
        JSON.parse(await readFile(join(dir, "thread-pauses.json"), "utf8")) as {
          trees: { root: ThreadRef; cause?: string }[];
        }
      ).trees.map((tree) => [tree.root.sessionId, tree.cause]),
    );
  const DISK_TEXT =
    "Resumed after the disk was almost full: the current step was stopped before it finished.";

  const { dir, host, owner } = await setup();
  expect(owner.viewOf(ref("A"))?.cause).toBe("disk");
  expect(owner.viewOf(ref("B"))?.cause).toBe("disk");
  expect(owner.viewOf(ref("U"))?.cause).toBe("user");
  expect(owner.viewOf(ref("Q"))?.cause).toBe("user");
  expect(owner.isPaused(ref("I"))).toBe(false);
  expect(host.stopped.map((entry) => entry.id).sort()).toEqual(["A", "A1", "B", "Q"]);
  expect(host.stopped.every((entry) => entry.queueBefore === entry.queueAfter)).toBe(true);
  expect(host.queueOf(ref("A1")).map((entry) => entry.id)).toEqual(["q1"]);
  expect(await causes(dir)).toEqual({ A: "disk", B: "disk", U: undefined, Q: undefined });

  for (const name of ["A", "A1", "B", "Q"]) owner.runEnded(ref(name), { endedByPause: false });
  await owner.setDiskCritical(false);
  await owner.flush();
  expect(host.resumed.map((entry) => entry.id).sort()).toEqual(["A", "A1", "B"]);
  expect(host.resumed.every((entry) => entry.text === DISK_TEXT)).toBe(true);
  expect(owner.isPaused(ref("A"))).toBe(false);
  expect(owner.isPaused(ref("B"))).toBe(false);
  expect(owner.isPaused(ref("U"))).toBe(true);
  expect(owner.isPaused(ref("Q"))).toBe(true);

  const again = await setup();
  const restartedHost = new FakeHost();
  restartedHost.topologyValue = again.host.topologyValue;
  restartedHost.queues.set(key(ref("A1")), [message("q1", "queued A1")]);
  const restarted = new ThreadPauseOwner(restartedHost, new ThreadPauseStore(again.dir));
  await restarted.load();
  expect(restarted.viewOf(ref("A"))?.cause).toBe("disk");
  expect(restarted.viewOf(ref("B"))?.cause).toBe("disk");
  await restarted.setDiskCritical(false);
  await restarted.flush();
  expect(restartedHost.resumed.map((entry) => entry.id).sort()).toEqual(["A", "A1", "B"]);
  expect(restarted.isPaused(ref("U"))).toBe(true);
  expect(restarted.isPaused(ref("Q"))).toBe(true);
});

test("a second critical reading does not stop a thread the user resumed anyway", async () => {
  const dir = await userDataDir();
  const host = new FakeHost();
  host.running.add(key(ref("A")));
  const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
  await owner.load();
  await owner.setDiskCritical(true);
  host.running.delete(key(ref("A")));
  await owner.resume(ref("A"));
  host.running.add(key(ref("A")));
  await owner.setDiskCritical(true);
  expect(host.stopped.map((entry) => entry.id)).toEqual(["A"]);
});

test("an automatic continue that meets a new critical level leaves the tree paused", async () => {
  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  {
    const dir = await userDataDir();
    const host = new FakeHost();
    host.running.add(key(ref("A")));
    const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
    await owner.load();
    await owner.setDiskCritical(true);
    let release!: () => void;
    host.prepareHold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const continuing = owner.setDiskCritical(false);
    await flush();
    await owner.setDiskCritical(true);
    release();
    await continuing;
    await owner.flush();
    expect(host.resumed).toEqual([]);
    expect(owner.viewOf(ref("A"))?.state).toBe("paused");
    host.prepareHold = undefined;
    await owner.setDiskCritical(false);
    await owner.flush();
    expect(host.resumed).toEqual([{ id: "A", text: DISK_NOTE.text }]);
  }
  {
    const dir = await userDataDir();
    const host = new FakeHost();
    host.running.add(key(ref("B")));
    const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
    await owner.load();
    await owner.setDiskCritical(true);
    host.onResumeAfterPause = (thread) => {
      host.running.add(key(thread));
      owner.setDiskCritical(true).catch(() => undefined);
    };
    await owner.setDiskCritical(false);
    await owner.flush();
    expect(owner.isPaused(ref("B"))).toBe(true);
    await expect
      .poll(() => host.stopped.filter((entry) => entry.id === "B").length)
      .toBeGreaterThanOrEqual(2);
  }
});

test("a critical level that arrives while a continue is dispatched keeps the tree paused and stops the run", async () => {
  const dir = await userDataDir();
  const host = new FakeHost();
  host.running.add(key(ref("B")));
  const owner = new ThreadPauseOwner(host, new ThreadPauseStore(dir));
  await owner.load();
  await owner.setDiskCritical(true);
  host.stopped.length = 0;
  let release!: () => void;
  host.resumeHold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const continuing = owner.setDiskCritical(false);
  await expect.poll(() => host.resumed.length).toBe(1);
  await owner.setDiskCritical(true);
  release();
  await continuing;
  await owner.flush();
  host.running.add(key(ref("B")));
  owner.runStarted(ref("B"));
  expect(owner.isPaused(ref("B"))).toBe(true);
  expect(owner.viewOf(ref("B"))?.cause).toBe("disk");
  const saved = await savedTrees(dir);
  expect(saved.trees).toHaveLength(1);
  expect(saved.trees[0]!.threads).toEqual([{ workspaceId: "w", sessionId: "B", cut: true }]);
  await expect.poll(() => host.stopped.map((entry) => entry.id)).toContain("B");
});
