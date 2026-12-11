import { randomUUID } from "node:crypto";
import fsp, { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { OrchestrationChildThread } from "../../contracts/desktop-state";
import { OrchestrationChildStore } from "../../electron/persistence/orchestration-child-store";

function makeChild(index: number): OrchestrationChildThread {
  const id = randomUUID();
  const createdAt = new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString();
  return {
    id,
    parentWorkspaceId: "ws",
    parentSessionId: "parent",
    childWorkspaceId: "ws",
    childSessionId: `session-${index}`,
    title: `Child ${index}`,
    goal: `Goal ${index}`,
    status: "complete",
    latestTranscript: `Goal ${index}`,
    transcript: [],
    evidence: Array.from({ length: 50 }, (_, n) => ({
      id: `${id}-e${n}`,
      childThreadId: id,
      kind: "worker_report" as const,
      source: "worker-reported" as const,
      status: "reported" as const,
      title: `Report ${n}`,
      detail: "x".repeat(1_000),
      createdAt,
    })),
    createdAt,
    updatedAt: createdAt,
  };
}

async function newUserData(): Promise<string> {
  return mkdtemp(join(tmpdir(), "child-store-"));
}

/** Holds the first `mkdir` of `folder` until `release()`; then fails with `failWith` or runs it. */
function holdFirstMkdir(folder: string, failWith?: string) {
  const original = fsp.mkdir;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let signalEntered!: () => void;
  const entered = new Promise<void>((resolve) => (signalEntered = resolve));
  let armed = true;
  const patched = async (path: Parameters<typeof fsp.mkdir>[0], ...rest: unknown[]) => {
    if (armed && String(path) === folder) {
      armed = false;
      signalEntered();
      await held;
      if (failWith) throw new Error(failWith);
    }
    return (original as (...args: unknown[]) => Promise<string | undefined>)(path, ...rest);
  };
  (fsp as { mkdir: unknown }).mkdir = patched;
  syncBuiltinESMExports();
  return {
    entered,
    release,
    restore: () => {
      (fsp as { mkdir: unknown }).mkdir = original;
      syncBuiltinESMExports();
    },
  };
}

/**
 * While armed, holds every `mkdir` of `folder` until the test releases that call. Each call's
 * `done` settles after the real `mkdir` ran.
 */
function gateMkdir(folder: string) {
  const original = fsp.mkdir;
  const calls: { release(): void; done: Promise<unknown> }[] = [];
  let armed = true;
  let signalFirst!: () => void;
  const first = new Promise<void>((resolve) => (signalFirst = resolve));
  (fsp as { mkdir: unknown }).mkdir = (path: unknown, ...rest: unknown[]) => {
    const run = () => (original as (...args: unknown[]) => Promise<unknown>)(path, ...rest);
    if (!armed || String(path) !== folder) return run();
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const done = held.then(run);
    calls.push({ release, done });
    if (calls.length === 1) signalFirst();
    return done;
  };
  syncBuiltinESMExports();
  return {
    calls,
    first,
    disarm: () => {
      armed = false;
    },
    restore: () => {
      (fsp as { mkdir: unknown }).mkdir = original;
      syncBuiltinESMExports();
    },
  };
}

const flushCallbacks = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Counts `readFile` calls on paths under `folder` until `restore()`. */
function countReads(folder: string) {
  const original = fsp.readFile;
  const counter = { calls: 0, restore: () => {} };
  (fsp as { readFile: unknown }).readFile = (path: unknown, ...rest: unknown[]) => {
    if (String(path).startsWith(folder)) counter.calls += 1;
    return (original as (...args: unknown[]) => Promise<unknown>)(path, ...rest);
  };
  syncBuiltinESMExports();
  counter.restore = () => {
    (fsp as { readFile: unknown }).readFile = original;
    syncBuiltinESMExports();
  };
  return counter;
}

/** Counts `JSON.stringify` calls that serialize a child or a child envelope until `restore()`. */
function countChildSerializations() {
  const original = JSON.stringify;
  const counter = { calls: 0, restore: () => {} };
  JSON.stringify = ((value: unknown, ...rest: unknown[]) => {
    if (
      typeof value === "object" &&
      value !== null &&
      ("child" in value || "childSessionId" in value)
    )
      counter.calls += 1;
    return (original as (...args: unknown[]) => string)(value, ...rest);
  }) as typeof JSON.stringify;
  counter.restore = () => {
    JSON.stringify = original;
  };
  return counter;
}

/** "pending" when the promise has not settled within 200 ms. Decides nothing by wall clock. */
async function stillPending(promise: Promise<unknown>): Promise<"pending" | "done"> {
  return Promise.race([
    promise.then(
      () => "done" as const,
      () => "done" as const,
    ),
    new Promise<"pending">((resolve) => setTimeout(() => resolve("pending"), 200)),
  ]);
}

const childFileTitle = async (folder: string, id: string): Promise<string> =>
  (
    JSON.parse(await readFile(join(folder, `${encodeURIComponent(id)}.json`), "utf8")) as {
      child: OrchestrationChildThread;
    }
  ).child.title;

test("a save writes only the children that changed", async () => {
  const userData = await newUserData();
  const folder = join(userData, "orchestration-children");
  const children = Array.from({ length: 270 }, (_, index) => makeChild(index));
  const store = new OrchestrationChildStore(userData);

  expect(await store.save(children)).toHaveLength(270);
  const files = (await readdir(folder)).filter((name) => name.endsWith(".json"));
  expect(files).toHaveLength(270);
  const byId = new Map(children.map((child) => [child.id, child]));
  for (const name of files) {
    const text = await readFile(join(folder, name), "utf8");
    expect(text.endsWith("\n")).toBe(true);
    expect(text.slice(0, -1)).not.toContain("\n");
    const envelope = JSON.parse(text) as { version: number; child: OrchestrationChildThread };
    expect(Object.keys(envelope).sort()).toEqual(["child", "version"]);
    expect(envelope.version).toBe(1);
    expect(envelope.child).toEqual(byId.get(decodeURIComponent(name.slice(0, -".json".length))));
  }
  const inodes = async () =>
    new Map(
      await Promise.all(
        files.map(async (name) => [name, (await stat(join(folder, name))).ino] as const),
      ),
    );
  const before = await inodes();

  const copies = structuredClone(children) as OrchestrationChildThread[];
  const changed = structuredClone(copies) as OrchestrationChildThread[];
  const target = changed[100]!;
  const lastEvidence = target.evidence.at(-1)!;
  changed[100] = {
    ...target,
    evidence: [...target.evidence.slice(0, -1), { ...lastEvidence, status: "accepted" }],
  };

  const reads = countReads(folder);
  try {
    const serialized = countChildSerializations();
    let secondIds: readonly string[];
    try {
      secondIds = await store.save(copies);
    } finally {
      serialized.restore();
    }
    expect(secondIds).toEqual([]);
    expect(serialized.calls).toBe(0);
    expect(await inodes()).toEqual(before);

    const serializedThird = countChildSerializations();
    let thirdIds: readonly string[];
    try {
      thirdIds = await store.save(changed);
    } finally {
      serializedThird.restore();
    }
    expect(thirdIds).toEqual([target.id]);
    expect(serializedThird.calls).toBe(1);
  } finally {
    reads.restore();
  }
  expect(reads.calls).toBe(0);
  const after = await inodes();
  const differing = [...after].filter(([name, ino]) => before.get(name) !== ino);
  expect(differing.map(([name]) => name)).toEqual([`${encodeURIComponent(target.id)}.json`]);

  // The saved form leaves an empty `command` out, so this changes nothing on disk.
  const fourth = structuredClone(changed) as OrchestrationChildThread[];
  const other = fourth[7]!;
  fourth[7] = {
    ...other,
    evidence: [{ ...other.evidence[0]!, command: "" }, ...other.evidence.slice(1)],
  };
  expect(await store.save(fourth)).toEqual([]);
  expect(await inodes()).toEqual(after);

  const loaded = await new OrchestrationChildStore(userData).load();
  const expected = [...changed].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
  expect(loaded).toEqual(expected);
});

test("a save waits for child writes still in flight", async () => {
  const base = makeChild(0);

  // Order: a newer save started while an older write is held lands last, even when the
  // newer save's own setup is let finish first.
  {
    const userData = await newUserData();
    const folder = join(userData, "orchestration-children");
    const gate = gateMkdir(folder);
    try {
      const store = new OrchestrationChildStore(userData);
      const older = store.save([{ ...base, title: "older" }]);
      await gate.first;
      const newer = store.save([{ ...base, title: "newer" }]);
      await flushCallbacks();
      for (let index = 1; index < gate.calls.length; index++) {
        gate.calls[index]!.release();
        await gate.calls[index]!.done;
        await flushCallbacks();
      }
      gate.disarm();
      gate.calls[0]!.release();
      await Promise.all([older, newer]);
      expect(await childFileTitle(folder, base.id)).toBe("newer");
    } finally {
      gate.restore();
    }
  }

  // Join: a save of an unchanged copy waits for the held write.
  {
    const userData = await newUserData();
    const folder = join(userData, "orchestration-children");
    const hold = holdFirstMkdir(folder);
    try {
      const store = new OrchestrationChildStore(userData);
      const first = store.save([{ ...base, title: "renamed" }]);
      await hold.entered;
      const again = store.save([structuredClone({ ...base, title: "renamed" })]);
      expect(await stillPending(again)).toBe("pending");
      hold.release();
      await first;
      expect(await again).toEqual([]);
      expect(await childFileTitle(folder, base.id)).toBe("renamed");
    } finally {
      hold.restore();
    }
  }

  // Failure: saves that joined a failed write reject with its error; the next save writes again.
  {
    const userData = await newUserData();
    const folder = join(userData, "orchestration-children");
    const hold = holdFirstMkdir(folder, "held failure");
    try {
      const store = new OrchestrationChildStore(userData);
      const first = store.save([base]);
      await hold.entered;
      const again = store.save([structuredClone(base)]);
      hold.release();
      await expect(first).rejects.toThrow("held failure");
      await expect(again).rejects.toThrow("held failure");
      expect(await store.save([structuredClone(base)])).toEqual([base.id]);
      expect(await childFileTitle(folder, base.id)).toBe(base.title);
    } finally {
      hold.restore();
    }
  }
});

test("a damaged child file is recovered from its backup or left unchanged", async () => {
  const child = makeChild(1);
  const name = `${encodeURIComponent(child.id)}.json`;

  const recoverable = await newUserData();
  const folder = join(recoverable, "orchestration-children");
  await mkdir(folder, { recursive: true });
  const goodBytes = `${JSON.stringify({ version: 1, child })}\n`;
  await writeFile(`${join(folder, name)}.bak`, goodBytes);
  await writeFile(join(folder, name), "{ damaged");
  const store = new OrchestrationChildStore(recoverable);
  const loaded = await store.load();
  expect(loaded.map((entry) => entry.id)).toEqual([child.id]);
  expect(await store.save([{ ...loaded[0]!, title: "Renamed" }])).toEqual([child.id]);
  const corrupt = (await readdir(folder)).filter((entry) => entry.includes(".corrupt."));
  expect(corrupt).toHaveLength(1);
  expect(await readFile(join(folder, corrupt[0]!), "utf8")).toBe("{ damaged");
  const reloaded = await new OrchestrationChildStore(recoverable).load();
  expect(reloaded[0]?.title).toBe("Renamed");

  const unusable = await newUserData();
  const unusableFolder = join(unusable, "orchestration-children");
  await mkdir(unusableFolder, { recursive: true });
  await writeFile(join(unusableFolder, name), "{ damaged");
  await expect(new OrchestrationChildStore(unusable).load()).rejects.toThrow(name);
  expect(await readFile(join(unusableFolder, name), "utf8")).toBe("{ damaged");

  // Only the backup is left, for example after a crash while the writer replaced the primary.
  const backupOnly = await newUserData();
  const backupOnlyFolder = join(backupOnly, "orchestration-children");
  await mkdir(backupOnlyFolder, { recursive: true });
  await writeFile(`${join(backupOnlyFolder, name)}.bak`, goodBytes);
  await writeFile(join(backupOnlyFolder, `${name}.123.abc.tmp`), "partial");
  expect(await new OrchestrationChildStore(backupOnly).load()).toEqual([child]);

  // Valid JSON that is not a valid child is never replaced by an older backup.
  const invalidChild = await newUserData();
  const invalidChildFolder = join(invalidChild, "orchestration-children");
  await mkdir(invalidChildFolder, { recursive: true });
  const invalidBytes = '{"version":1,"child":{}}';
  await writeFile(join(invalidChildFolder, name), invalidBytes);
  await writeFile(`${join(invalidChildFolder, name)}.bak`, goodBytes);
  await expect(new OrchestrationChildStore(invalidChild).load()).rejects.toThrow(name);
  expect(await readFile(join(invalidChildFolder, name), "utf8")).toBe(invalidBytes);
  expect(await readFile(`${join(invalidChildFolder, name)}.bak`, "utf8")).toBe(goodBytes);
});
