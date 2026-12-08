import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { flatPng, stubDecodeRaster } from "../helpers/png-fixture";
import {
  WorkspaceIconOwner,
  type IconWorkspace,
  type WorkspaceIconOwnerOptions,
} from "../../electron/workspace/workspace-icons/owner";

const png = (): Buffer => flatPng(4, 4);

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function put(root: string, relative: string, contents: Buffer | string): Promise<void> {
  await mkdir(dirname(join(root, relative)), { recursive: true });
  await writeFile(join(root, relative), contents);
}

function makeOwner(userDataDir: string, extra: Partial<WorkspaceIconOwnerOptions> = {}) {
  const scans: string[] = [];
  const owner = new WorkspaceIconOwner({
    userDataDir,
    pick: async () => null,
    decodeRaster: stubDecodeRaster,
    onChanged: () => undefined,
    onScan: (path) => scans.push(path),
    ...extra,
  });
  return { owner, scans };
}

const workspace = (id: string, path: string): IconWorkspace => ({ id, path, name: id });

interface SavedFile {
  version: number;
  entries: Record<string, { status: string; file?: string; sourcePath?: string }>;
}

async function savedFile(userDataDir: string): Promise<SavedFile> {
  return JSON.parse(await readFile(join(userDataDir, "workspace-icons.json"), "utf8")) as SavedFile;
}

async function storedIcons(userDataDir: string): Promise<string[]> {
  return readdir(join(userDataDir, "workspace-icons")).catch(() => []);
}

test("projects without an icon are scanned once per start", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const base = await tempDir("pi-icon-owner-project-");
  const [a, b, c, d] = ["a", "b", "c", "d"].map((name) => join(base, name));
  for (const folder of [a, b, c, d]) await mkdir(folder!);
  const iconFile = "0123456789ab-ba9876543210.png";
  await mkdir(join(userData, "workspace-icons"));
  await writeFile(join(userData, "workspace-icons", iconFile), png());
  const detectedAt = "2026-01-01T00:00:00.000Z";
  const entries = {
    "ws-a": { status: "none", detectedAt },
    "ws-b": { status: "hidden", detectedAt },
    "ws-c": { status: "icon", file: iconFile, sourcePath: "old.png", detectedAt },
  };
  await writeFile(join(userData, "workspace-icons.json"), JSON.stringify({ version: 1, entries }));
  const all = [
    workspace("ws-a", a!),
    workspace("ws-b", b!),
    workspace("ws-c", c!),
    workspace("ws-d", d!),
  ];

  const first = makeOwner(userData);
  await first.owner.initialize();
  first.owner.ensureDetected(all);
  await first.owner.idle();
  first.owner.ensureDetected(all);
  await first.owner.idle();
  expect([...first.scans].sort()).toEqual([a, d].sort());
  const saved = await savedFile(userData);
  expect(saved.version).toBe(1);
  expect(saved.entries).toEqual({ "ws-b": entries["ws-b"], "ws-c": entries["ws-c"] });

  const next = makeOwner(userData);
  await next.owner.initialize();
  next.owner.ensureDetected(all);
  await next.owner.idle();
  expect([...next.scans].sort()).toEqual([a, d].sort());
});

test("an unreadable candidate is skipped", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const base = await tempDir("pi-icon-owner-project-");
  const both = join(base, "both");
  const only = join(base, "only");
  await put(both, "build/icon.png", png());
  await put(both, "public/favicon.png", png());
  await put(only, "build/icon.png", png());
  const eio = () => Object.assign(new Error("EIO"), { code: "EIO" });
  const { owner } = makeOwner(userData, {
    readFile: async (path) => {
      if (path.endsWith("/build/icon.png")) throw eio();
      return readFile(path);
    },
  });
  await owner.initialize();
  await owner.detect(workspace("ws-both", both));
  await owner.detect(workspace("ws-only", only));
  const saved = await savedFile(userData);
  expect(saved.entries["ws-both"]).toMatchObject({
    status: "icon",
    sourcePath: "public/favicon.png",
  });
  expect(saved.entries["ws-only"]).toBeUndefined();
  expect(owner.iconUrlFor("ws-only")).toBeUndefined();
  expect(await storedIcons(userData)).toEqual([saved.entries["ws-both"]!.file]);
});

test("detecting again with no icon left shows no icon", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const project = await tempDir("pi-icon-owner-project-");
  await put(project, "build/icon.png", png());
  const { owner } = makeOwner(userData);
  await owner.initialize();
  const ws = workspace("ws-1", project);
  await owner.detect(ws);
  const stored = (await savedFile(userData)).entries["ws-1"];
  expect(stored?.status).toBe("icon");
  expect(await storedIcons(userData)).toEqual([stored!.file]);

  await rm(join(project, "build", "icon.png"));
  await owner.detect(ws);
  expect(owner.iconUrlFor("ws-1")).toBeUndefined();
  expect((await savedFile(userData)).entries["ws-1"]).toBeUndefined();
  expect(await storedIcons(userData)).toEqual([]);
});
