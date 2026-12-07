import { lstat, opendir, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { flatPng, stubDecodeRaster } from "../helpers/png-fixture";
import {
  WorkspaceIconOwner,
  type IconWorkspace,
} from "../../electron/workspace/workspace-icons/owner";

const png = (): Buffer => flatPng(4, 4);

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function put(root: string, relative: string, contents: Buffer | string): Promise<void> {
  await mkdir(dirname(join(root, relative)), { recursive: true });
  await writeFile(join(root, relative), contents);
}

function failingReader(failing: string, code: string) {
  return async (path: string) => {
    if (path.endsWith(`/${failing}`)) throw Object.assign(new Error(code), { code });
    return opendir(path);
  };
}

function makeOwner(userDataDir: string, retryDelayMs = 500) {
  const scans: string[] = [];
  const owner = new WorkspaceIconOwner({
    userDataDir,
    pick: async () => null,
    decodeRaster: stubDecodeRaster,
    onChanged: () => undefined,
    onScan: (path) => scans.push(path),
    scanOptions: { openDirectory: failingReader("docs", "EIO") },
    retryDelayMs,
  });
  return { owner, scans };
}

const workspace = (id: string, path: string): IconWorkspace => ({ id, path, name: id });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function savedFile(userDataDir: string): Promise<{
  version: number;
  entries: Record<string, { status: string; sourcePath?: string }>;
}> {
  return JSON.parse(await readFile(join(userDataDir, "workspace-icons.json"), "utf8")) as Awaited<
    ReturnType<typeof savedFile>
  >;
}

test("an icon found by an incomplete scan is kept", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const project = await tempDir("pi-icon-owner-project-");
  await put(project, "build/icon.png", png());
  await mkdir(join(project, "docs"));
  const { owner, scans } = makeOwner(userData);
  await owner.initialize();
  const ws = workspace("ws-1", project);

  owner.ensureDetected([ws]);
  await owner.idle();
  expect((await savedFile(userData)).entries["ws-1"]).toMatchObject({
    status: "icon",
    sourcePath: "build/icon.png",
  });
  expect(scans).toHaveLength(1);

  owner.ensureDetected([ws]);
  await owner.idle();
  await sleep(600);
  owner.ensureDetected([ws]);
  await owner.idle();
  expect(scans).toHaveLength(1);
});

test("an incomplete scan stores nothing and is retried after the delay", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const base = await tempDir("pi-icon-owner-project-");
  const missing = join(base, "later");
  const invalid = join(base, "invalid");
  await put(invalid, "build/icon.png", "not an image");
  await mkdir(join(invalid, "docs"));
  const { owner, scans } = makeOwner(userData);
  await owner.initialize();
  const first = workspace("ws-missing", missing);
  const second = workspace("ws-invalid", invalid);

  owner.ensureDetected([first, second]);
  await owner.idle();
  expect(scans).toEqual([missing, invalid]);
  expect(owner.iconUrlFor("ws-missing")).toBeUndefined();
  expect(owner.iconUrlFor("ws-invalid")).toBeUndefined();
  await expect(readFile(join(userData, "workspace-icons.json"), "utf8")).rejects.toThrow();

  owner.ensureDetected([first, second]);
  await owner.idle();
  expect(scans).toHaveLength(2);

  await put(missing, "build/icon.png", png());
  await sleep(600);
  owner.ensureDetected([first]);
  await owner.idle();
  expect(scans).toHaveLength(3);
  expect((await savedFile(userData)).entries["ws-missing"]).toMatchObject({
    status: "icon",
    sourcePath: "build/icon.png",
  });
});

test("old none found outcomes are detected once more", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const base = await tempDir("pi-icon-owner-project-");
  const [a, b, c] = ["a", "b", "c"].map((name) => join(base, name));
  await put(a!, "docs/itch/favicon-blackhole-512.png", png());
  await mkdir(b!);
  await mkdir(c!);
  await mkdir(join(userData, "workspace-icons"));
  const iconFile = "0123456789ab-ba9876543210.png";
  const storedPng = png();
  await writeFile(join(userData, "workspace-icons", iconFile), storedPng);
  const detectedAt = "2026-01-01T00:00:00.000Z";
  await writeFile(
    join(userData, "workspace-icons.json"),
    JSON.stringify({
      version: 1,
      entries: {
        "ws-a": { status: "none", detectedAt },
        "ws-b": { status: "hidden", detectedAt },
        "ws-c": { status: "icon", file: iconFile, sourcePath: "old.png", detectedAt },
      },
    }),
  );
  const all = [workspace("ws-a", a!), workspace("ws-b", b!), workspace("ws-c", c!)];

  const scans: string[] = [];
  const open = () =>
    new WorkspaceIconOwner({
      userDataDir: userData,
      pick: async () => null,
      decodeRaster: stubDecodeRaster,
      onChanged: () => undefined,
      onScan: (path) => scans.push(path),
    });
  const first = open();
  await first.initialize();
  first.ensureDetected(all);
  await first.idle();
  expect(scans).toEqual([a]);
  const saved = await savedFile(userData);
  expect(saved.version).toBe(2);
  expect(saved.entries["ws-a"]).toMatchObject({
    status: "icon",
    sourcePath: "docs/itch/favicon-blackhole-512.png",
  });
  expect(saved.entries["ws-b"]?.status).toBe("hidden");
  expect(saved.entries["ws-c"]).toMatchObject({ status: "icon", sourcePath: "old.png" });

  const second = open();
  await second.initialize();
  second.ensureDetected(all);
  await second.idle();
  expect(scans).toEqual([a]);
  const url = second.iconUrlFor("ws-c");
  expect(url).toBeDefined();
  const served = await second.iconResponse(url!);
  expect(served.status).toBe(200);
  expect(Buffer.from(await served.arrayBuffer()).equals(storedPng)).toBe(true);
});

test("an unreadable favicon stores nothing and is retried", async () => {
  for (const failing of ["lstat", "readFile"] as const) {
    const userData = await tempDir("pi-icon-owner-data-");
    const project = await tempDir("pi-icon-owner-project-");
    await put(project, "public/favicon.png", png());
    const eio = () => Object.assign(new Error("EIO"), { code: "EIO" });
    let broken = true;
    const scans: string[] = [];
    const owner = new WorkspaceIconOwner({
      userDataDir: userData,
      pick: async () => null,
      decodeRaster: stubDecodeRaster,
      onChanged: () => undefined,
      onScan: (path) => scans.push(path),
      retryDelayMs: 300,
      scanOptions: {
        statFile: async (path) => {
          if (broken && failing === "lstat" && path.endsWith("favicon.png")) throw eio();
          return lstat(path);
        },
      },
      readFile: async (path) => {
        if (broken && failing === "readFile") throw eio();
        return readFile(path);
      },
    });
    await owner.initialize();
    const ws = workspace("ws-1", project);
    owner.ensureDetected([ws]);
    await owner.idle();
    expect(scans, failing).toHaveLength(1);
    expect(owner.iconUrlFor("ws-1"), failing).toBeUndefined();
    await expect(readFile(join(userData, "workspace-icons.json"), "utf8")).rejects.toThrow();

    broken = false;
    await sleep(400);
    owner.ensureDetected([ws]);
    await owner.idle();
    expect(scans, failing).toHaveLength(2);
    expect((await savedFile(userData)).entries["ws-1"]?.status, failing).toBe("icon");
  }
});

test("a corrupt icns is not usable and none is stored once", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const project = await tempDir("pi-icon-owner-project-");
  await put(project, "build/icon.icns", "this is not an icns file");
  const scans: string[] = [];
  const owner = new WorkspaceIconOwner({
    userDataDir: userData,
    pick: async () => null,
    decodeRaster: stubDecodeRaster,
    onChanged: () => undefined,
    onScan: (path) => scans.push(path),
    retryDelayMs: 0,
    scanOptions: { allowIcns: true },
  });
  await owner.initialize();
  const ws = workspace("ws-1", project);
  owner.ensureDetected([ws]);
  await owner.idle();
  expect((await savedFile(userData)).entries["ws-1"]?.status).toBe("none");
  owner.ensureDetected([ws]);
  await owner.idle();
  expect(scans).toHaveLength(1);
});

test("detect icon again ignores the retry delay", async () => {
  const userData = await tempDir("pi-icon-owner-data-");
  const project = join(await tempDir("pi-icon-owner-project-"), "later");
  const { owner, scans } = makeOwner(userData, 60_000);
  await owner.initialize();
  const ws = workspace("ws-later", project);
  owner.ensureDetected([ws]);
  await owner.idle();
  expect(scans).toHaveLength(1);

  await put(project, "build/icon.png", png());
  owner.ensureDetected([ws]);
  await owner.idle();
  expect(scans).toHaveLength(1);

  await owner.detect(ws);
  expect(scans).toHaveLength(2);
  expect((await savedFile(userData)).entries["ws-later"]).toMatchObject({
    status: "icon",
    sourcePath: "build/icon.png",
  });
});
