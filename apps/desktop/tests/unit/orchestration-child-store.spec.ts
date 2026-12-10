import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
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

test("a save writes only the children that changed", async () => {
  const userData = await newUserData();
  const folder = join(userData, "orchestration-children");
  const children = Array.from({ length: 270 }, (_, index) => makeChild(index));
  const store = new OrchestrationChildStore(userData);

  expect(await store.save(children)).toHaveLength(270);
  const files = (await readdir(folder)).filter((name) => name.endsWith(".json"));
  expect(files).toHaveLength(270);
  for (const name of files.slice(0, 5)) {
    const text = await readFile(join(folder, name), "utf8");
    expect(text.trimEnd()).not.toContain("\n");
    expect((JSON.parse(text) as { version: number }).version).toBe(1);
  }
  const inodes = async () =>
    new Map(
      await Promise.all(
        files.map(async (name) => [name, (await stat(join(folder, name))).ino] as const),
      ),
    );
  const before = await inodes();

  const copies = structuredClone(children) as OrchestrationChildThread[];
  expect(await store.save(copies)).toEqual([]);
  expect(await inodes()).toEqual(before);

  const changed = structuredClone(copies) as OrchestrationChildThread[];
  const target = changed[100]!;
  const lastEvidence = target.evidence.at(-1)!;
  changed[100] = {
    ...target,
    evidence: [...target.evidence.slice(0, -1), { ...lastEvidence, status: "accepted" }],
  };
  expect(await store.save(changed)).toEqual([target.id]);
  const after = await inodes();
  const differing = [...after].filter(([name, ino]) => before.get(name) !== ino);
  expect(differing.map(([name]) => name)).toEqual([`${encodeURIComponent(target.id)}.json`]);

  const loaded = await new OrchestrationChildStore(userData).load();
  expect(loaded).toHaveLength(270);
  const expected = [...changed].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
  expect(loaded.map((child) => child.id)).toEqual(expected.map((child) => child.id));
  expect(loaded.find((child) => child.id === target.id)?.evidence.at(-1)?.status).toBe("accepted");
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
});
