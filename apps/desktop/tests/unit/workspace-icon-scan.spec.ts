import { execFileSync } from "node:child_process";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { lstat, mkdir, mkdtemp, opendir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { crc32 } from "node:zlib";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import {
  normalizeIcon,
  normalizeIconBytes,
} from "../../electron/workspace/workspace-icons/normalize";
import {
  badFilterPng,
  bombPng,
  flatPng,
  makePng,
  pngChunk,
  stubDecodeRaster,
} from "../helpers/png-fixture";

const DECODE = { decodeRaster: stubDecodeRaster };
import {
  chooseWorkspaceIcons,
  type WorkspaceIconPickRequest,
} from "../../electron/workspace/workspace-icons/choose";
import {
  scanWorkspaceIcons,
  type WorkspaceIconCandidate,
} from "../../electron/workspace/workspace-icons/scan";

type PickWorkspaceIcon =
  typeof import("../../../../packages/pi-sdk-driver/src/workspace-icon-picker").pickWorkspaceIcon;

// The driver is ESM-only; a native import keeps Playwright's CommonJS loader from rewriting it.
async function loadDriverPicker(): Promise<PickWorkspaceIcon> {
  const url = pathToFileURL(
    join(__dirname, "../../../../packages/pi-sdk-driver/dist/workspace-icon-picker.js"),
  ).href;
  const native = new Function("specifier", "return import(specifier)") as (
    specifier: string,
  ) => Promise<{ pickWorkspaceIcon: PickWorkspaceIcon }>;
  return (await native(url)).pickWorkspaceIcon;
}

async function project(files: Record<string, string | Buffer>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pi-icon-scan-"));
  for (const [relative, contents] of Object.entries(files)) {
    await mkdir(dirname(join(root, relative)), { recursive: true });
    await writeFile(join(root, relative), contents);
  }
  return root;
}

const paths = (candidates: readonly WorkspaceIconCandidate[]) =>
  candidates.map((candidate) => candidate.path);

test("an iOS AppIcon set is found", async () => {
  const set = "App/Assets.xcassets/AppIcon.appiconset";
  const root = await project({
    [`${set}/Contents.json`]: JSON.stringify({
      images: [
        { size: "20x20", scale: "2x", filename: "icon-40.png", idiom: "iphone" },
        { size: "60x60", scale: "3x", filename: "icon-180.png", idiom: "iphone" },
        { size: "1024x1024", scale: "1x", filename: "icon-1024.png", idiom: "ios-marketing" },
      ],
    }),
    [`${set}/icon-40.png`]: "png",
    [`${set}/icon-180.png`]: "png",
    [`${set}/icon-1024.png`]: "png",
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual([`${set}/icon-1024.png`]);
});

test("electron and web icons are found", async () => {
  const root = await project({ "build/icon.png": "png", "public/favicon.svg": "<svg/>" });
  expect(paths((await scanWorkspaceIcons(root)).candidates).sort()).toEqual([
    "build/icon.png",
    "public/favicon.svg",
  ]);
});

test("tauri, android, apple-touch and logo icons are found", async () => {
  const root = await project({
    "src-tauri/icons/icon.png": "png",
    "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png": "png",
    "android/app/src/main/res/mipmap-mdpi/ic_launcher.png": "png",
    "web/apple-touch-icon.png": "png",
    "assets/logo.png": "png",
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates).sort()).toEqual([
    "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
    "assets/logo.png",
    "src-tauri/icons/icon.png",
    "web/apple-touch-icon.png",
  ]);
  const order = paths(candidates);
  expect(order.indexOf("src-tauri/icons/icon.png")).toBeLessThan(
    order.indexOf("web/apple-touch-icon.png"),
  );
  expect(order.indexOf("web/apple-touch-icon.png")).toBeLessThan(order.indexOf("assets/logo.png"));
});

test("dependency folders are skipped", async () => {
  const root = await project({
    "node_modules/some-lib/icon.png": "png",
    "node_modules/some-lib/logo.png": "png",
    "ios/Pods/Thing/favicon.png": "png",
  });
  expect((await scanWorkspaceIcons(root)).candidates).toEqual([]);
});

test("a huge folder does not stall the scan", async () => {
  const root = await project({ "public/favicon.png": "png" });
  await mkdir(join(root, "bulk"));
  await Promise.all(
    Array.from({ length: 20_000 }, (_, index) =>
      writeFile(join(root, "bulk", `f${index}.txt`), ""),
    ),
  );
  const started = Date.now();
  const result = await scanWorkspaceIcons(root);
  expect(result.candidates).toBeInstanceOf(Array);
  expect(Date.now() - started).toBeLessThan(3_000);
});

test("files over the size limit are ignored", async () => {
  const root = await project({ "build/icon.png": "x".repeat(64) });
  expect((await scanWorkspaceIcons(root, { maxFileBytes: 16 })).candidates).toEqual([]);
});

interface RecordedPick {
  readonly requests: WorkspaceIconPickRequest[];
  readonly pick: (request: WorkspaceIconPickRequest) => Promise<string | null>;
}

function fakePicker(answer: string | null): RecordedPick {
  const requests: WorkspaceIconPickRequest[] = [];
  return {
    requests,
    pick: async (request) => {
      requests.push(request);
      return answer;
    },
  };
}

const SEVERAL = [
  "public/favicon.ico",
  "ios/App/Assets.xcassets/AppIcon.appiconset/icon-1024.png",
  "docs/logo.png",
];

async function several(): Promise<WorkspaceIconCandidate[]> {
  const root = await project(Object.fromEntries(SEVERAL.map((path) => [path, "png"])));
  return (await scanWorkspaceIcons(root, { allowIcns: false })).candidates;
}

test("a single candidate is used without a model request", async () => {
  const root = await project({ "build/icon.png": "png" });
  const picker = fakePicker("build/icon.png");
  const chosen = await chooseWorkspaceIcons((await scanWorkspaceIcons(root)).candidates, {
    projectName: "solo",
    pick: picker.pick,
  });
  expect(paths(chosen)).toEqual(["build/icon.png"]);
  expect(picker.requests).toEqual([]);
});

test("the model picks among several candidates", async () => {
  const candidates = await several();
  expect(paths(candidates)).toHaveLength(3);
  const picker = fakePicker(SEVERAL[1]!);
  const chosen = await chooseWorkspaceIcons(candidates, {
    projectName: "Wordlike",
    pick: picker.pick,
  });
  expect(chosen[0]?.path).toBe(SEVERAL[1]);
  expect(picker.requests).toHaveLength(1);
  expect(picker.requests[0]?.projectName).toBe("Wordlike");
  expect([...picker.requests[0]!.candidatePaths].sort()).toEqual([...SEVERAL].sort());
  expect(Object.keys(picker.requests[0]!).sort()).toEqual(["candidatePaths", "projectName"]);
});

test("an invalid model answer falls back to ranking", async () => {
  const candidates = await several();
  const chosen = await chooseWorkspaceIcons(candidates, {
    projectName: "Wordlike",
    pick: fakePicker("not/a/candidate.png").pick,
  });
  expect(paths(chosen)).toEqual(paths(candidates));
  expect(chosen[0]?.kind).toBe("appiconset");
});

test("without a usable model the ranking decides", async () => {
  const candidates = await several();
  const pickWorkspaceIcon = await loadDriverPicker();
  const savedEnv = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (
      key.endsWith("_API_KEY") ||
      ["ANTHROPIC_OAUTH_TOKEN", "COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"].includes(key)
    ) {
      delete process.env[key];
    }
  }
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.writeHead(500).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const agentDir = await mkdtemp(join(tmpdir(), "pi-icon-agent-"));
  const fallback = {
    anthropic: "claude-haiku-5-5",
    openai: "gpt-5.4-mini",
    google: "gemini-flash-latest",
    "github-copilot": "claude-haiku-5.5",
  };
  await writeFile(join(agentDir, "auth.json"), "{}");
  await writeFile(
    join(agentDir, "models.json"),
    JSON.stringify({
      providers: Object.fromEntries(
        Object.entries(fallback).map(([provider, id]) => [
          provider,
          {
            baseUrl,
            api: "openai-completions",
            headers: { Authorization: "Bearer local" },
            models: [
              {
                id,
                name: id,
                reasoning: false,
                input: ["text"],
                cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
                contextWindow: 128000,
                maxTokens: 4096,
              },
            ],
          },
        ]),
      ),
    }),
  );
  const warn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(" "));
  try {
    const chosen = await chooseWorkspaceIcons(candidates, {
      projectName: "Wordlike",
      pick: (request) =>
        pickWorkspaceIcon(
          { workspaceId: "ws", path: agentDir },
          { projectName: request.projectName, candidates: request.candidatePaths },
          { agentDir },
        ),
    });
    expect(requests).toEqual([]);
    expect(warnings.some((line) => /no usable title model/.test(line))).toBe(true);
    expect(paths(chosen)).toEqual(paths(candidates));
    expect(chosen[0]?.kind).toBe("appiconset");
  } finally {
    console.warn = warn;
    process.env = savedEnv;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("a failing picker leaves the ranking in place", async () => {
  const candidates = await several();
  const failing = await chooseWorkspaceIcons(candidates, {
    projectName: "Wordlike",
    pick: async () => {
      throw new Error("no model");
    },
  });
  expect(paths(failing)).toEqual(paths(candidates));
  expect(await chooseWorkspaceIcons(candidates, { projectName: "Wordlike" })).toHaveLength(3);
});

test("symlinked AppIcon images and Contents.json pointing outside the project are not candidates", async () => {
  const outside = await project({ "private.png": "secret", "Contents.json": "{}" });
  const set = "App/Assets.xcassets/AppIcon.appiconset";
  const root = await project({});
  await mkdir(join(root, set), { recursive: true });
  await writeFile(
    join(outside, "Contents.json"),
    JSON.stringify({ images: [{ size: "1024x1024", scale: "1x", filename: "icon.png" }] }),
  );
  await symlink(join(outside, "private.png"), join(root, set, "icon.png"));
  await symlink(join(outside, "Contents.json"), join(root, set, "Contents.json"));
  expect((await scanWorkspaceIcons(root)).candidates).toEqual([]);

  const plain = await project({
    [`${set}/Contents.json`]: JSON.stringify({
      images: [{ size: "1024x1024", scale: "1x", filename: "icon.png" }],
    }),
  });
  await symlink(join(outside, "private.png"), join(plain, set, "icon.png"));
  expect((await scanWorkspaceIcons(plain)).candidates).toEqual([]);
});

function failingReader(failing: string, code: string) {
  return async (path: string) => {
    if (path.endsWith(`/${failing}`)) throw Object.assign(new Error(code), { code });
    return opendir(path);
  };
}

test("a busy app still finds the icon", async () => {
  const files: Record<string, string> = { "apps/desktop/resources/icon.png": "png" };
  for (let index = 0; index < 600; index += 1) {
    files[`${["apps", "packages", "docs"][index % 3]}/pkg${index % 20}/f${index}.txt`] = "";
  }
  const root = await project(files);
  const scan = scanWorkspaceIcons(root);
  const until = Date.now() + 2_500;
  while (Date.now() < until) {
    // Block the event loop.
  }
  const result = await scan;
  expect(paths(result.candidates)).toContain("apps/desktop/resources/icon.png");
});

test("an unreadable project folder makes the scan incomplete", async () => {
  const root = join(await mkdtemp(join(tmpdir(), "pi-icon-scan-")), "missing");
  const result = await scanWorkspaceIcons(root);
  expect(result).toEqual({ candidates: [], incomplete: true });
});

test("a failing subfolder read makes the scan incomplete", async () => {
  const root = await project({ "build/icon.png": "png", "docs/readme.txt": "" });
  const failed = await scanWorkspaceIcons(root, { openDirectory: failingReader("docs", "EIO") });
  expect(paths(failed.candidates)).toEqual(["build/icon.png"]);
  expect(failed.incomplete).toBe(true);
  const forbidden = await scanWorkspaceIcons(root, {
    openDirectory: failingReader("docs", "EACCES"),
  });
  expect(paths(forbidden.candidates)).toEqual(["build/icon.png"]);
  expect(forbidden.incomplete).toBe(false);
});

test("named favicon variants are found", async () => {
  const root = await project({
    "docs/itch/favicon-blackhole-512.png": "png",
    "docs/itch/favicon-monogram-512.png": "png",
    "static/favicon_dark.png": "png",
    "docs/itch/logo.png": pngOf(1324, 222),
    "docs/itch/cover.png": "png",
    "build/index.html": "<html></html>",
    "build/other.png": "png",
    "dist/index.html": "<html></html>",
    "dist/image.png": "png",
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates).sort()).toEqual([
    "docs/itch/favicon-blackhole-512.png",
    "docs/itch/favicon-monogram-512.png",
    "static/favicon_dark.png",
  ]);
});

test("icons of other projects are not taken", async () => {
  const root = await project({
    "src/img/webometer-icon.png": "png",
    "src/img/vgw-icon.png": "png",
    "src/img/wordlike-icon.png": "png",
    "src/main.ts": "",
  });
  expect((await scanWorkspaceIcons(root)).candidates).toEqual([]);
});

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>';

const pngOf = flatPng;

function tinyPng(): Buffer {
  return pngOf(32, 32);
}

test("an inline svg favicon is found", async () => {
  const root = await project({
    "index.html": `<html><head>\n<link\n  rel="icon"\n  href="data:image/svg+xml,${encodeURIComponent(SVG)}"\n/>\n</head></html>`,
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual(["index.html#icon"]);
  const icon = await normalizeIconBytes(
    candidates[0]!.inline!.bytes,
    candidates[0]!.inline!.extension,
    DECODE,
  );
  expect(icon?.extension).toBe("svg");
  expect(icon?.bytes.toString("utf8").startsWith("<svg")).toBe(true);
});

test("a base64 png favicon is found", async () => {
  const root = await project({
    "public/index.html": `<link rel="shortcut icon" href="data:image/png;base64,${tinyPng().toString("base64")}">`,
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual(["public/index.html#icon"]);
  expect(candidates[0]!.inline?.extension).toBe("png");
  expect(candidates[0]!.inline?.bytes.equals(tinyPng())).toBe(true);
});

test("a base64 svg favicon is found", async () => {
  const root = await project({
    "index.html": `<link rel="icon" href="data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}">`,
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual(["index.html#icon"]);
  const icon = await normalizeIconBytes(
    candidates[0]!.inline!.bytes,
    candidates[0]!.inline!.extension,
    DECODE,
  );
  expect(icon?.extension).toBe("svg");
  expect(icon?.bytes.toString("utf8").startsWith("<svg")).toBe(true);
});

test("a linked icon file is found once", async () => {
  const root = await project({
    "index.html":
      '<link rel="icon" href="/brand/mark.png?v=3">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    "public/brand/mark.png": "png",
    "public/apple-touch-icon.png": "png",
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual(["public/apple-touch-icon.png", "public/brand/mark.png"]);
});

test("remote and outside icon links are ignored", async () => {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const parent = await mkdtemp(join(tmpdir(), "pi-icon-scan-"));
    const root = join(parent, "project");
    await mkdir(root);
    await writeFile(join(parent, "outside.png"), "png");
    await mkdir(join(parent, "elsewhere"));
    await writeFile(join(parent, "elsewhere", "escape.png"), "png");
    await symlink(join(parent, "elsewhere"), join(root, "linked"));
    await writeFile(
      join(root, "index.html"),
      [
        `<link rel="icon" href="http://${host}/a.png">`,
        `<link rel="icon" href="//${host}/b.png">`,
        '<link rel="icon" href="../outside.png">',
        '<link rel="icon" href="linked/escape.png">',
        '<link rel="icon" href="/missing.png">',
        '<link rel="icon" href="data:image/svg+xml,not-an-svg">',
        '<link rel="icon" href="data:image/gif;base64,R0lGODlhAQABAAAAACw=">',
        '<link rel="icon" href="data:image/svg+xml,%E0%A4%A">',
        `<link rel="icon" href="data:image/png,${encodeURIComponent(pngOf(32, 32).toString("latin1"))}">`,
        '<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%2F%3E">',
        `<link rel="icon" href="data:image/png;base64,${tinyPng().subarray(0, 8).toString("base64")}">`,
      ].join("\n"),
    );
    expect((await scanWorkspaceIcons(root)).candidates).toEqual([]);
    expect(requests).toEqual([]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("a declared icon ranks between apple-touch icons and favicon files", async () => {
  const root = await project({
    "web/apple-touch-icon.png": "png",
    "static/favicon.png": "png",
    "assets/logo.png": "png",
    "index.html": `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`,
  });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual([
    "web/apple-touch-icon.png",
    "index.html#icon",
    "static/favicon.png",
    "assets/logo.png",
  ]);
});

test("a failing file lookup makes the scan incomplete", async () => {
  const root = await project({ "public/favicon.png": "png", "build/icon.png": "png" });
  const statFile = async (path: string) => {
    if (path.endsWith("favicon.png")) throw Object.assign(new Error("EIO"), { code: "EIO" });
    return lstat(path);
  };
  const result = await scanWorkspaceIcons(root, { statFile });
  expect(paths(result.candidates)).toEqual(["build/icon.png"]);
  expect(result.incomplete).toBe(true);
});

test("an index.html reached through a symlinked folder is not read", async () => {
  const outside = await project({
    "index.html": `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`,
  });
  const root = await project({});
  await symlink(outside, join(root, "public"));
  expect((await scanWorkspaceIcons(root)).candidates).toEqual([]);
});

test("a linked icon swapped for an outside symlink is not read", async () => {
  const outside = await project({ "secret.png": pngOf(8, 8) });
  const root = await project({
    "index.html": '<link rel="icon" href="icon.png">',
    "icon.png": pngOf(8, 8),
  });
  const { candidates } = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual(["icon.png"]);
  await rm(join(root, "icon.png"));
  await symlink(join(outside, "secret.png"), join(root, "icon.png"));
  expect(
    await normalizeIcon(candidates[0]!.absolutePath, { ...DECODE, containedIn: root }),
  ).toBeUndefined();
  expect(await normalizeIcon(candidates[0]!.absolutePath, DECODE)).toBeDefined();
});

test("icon links with a > inside a quoted attribute are found and commented ones are not", async () => {
  const link = (extra: string) =>
    `<link title="Brand > icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}" rel="${extra}">`;
  const root = await project({
    "index.html": `<!-- ${link("icon")} -->\n${link("apple-touch-icon")}`,
  });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual([
    "index.html#apple-touch-icon",
  ]);
  const second = await project({ "index.html": `<!--\n<link rel="icon" href="/a.png">\n` });
  expect((await scanWorkspaceIcons(second)).candidates).toEqual([]);
  const third = await project({ "index.html": `<!-- x -->${link("icon")}` });
  expect(paths((await scanWorkspaceIcons(third)).candidates)).toEqual(["index.html#icon"]);
});

test("a file swapped between the containment check and the open is not read", async () => {
  const outside = await project({ "secret.png": pngOf(8, 8) });
  const root = await project({ "icon.png": pngOf(8, 8) });
  const swap = async (path: string) => {
    await rm(path);
    await symlink(join(outside, "secret.png"), path);
  };
  expect(
    await normalizeIcon(join(root, "icon.png"), { ...DECODE, containedIn: root, beforeOpen: swap }),
  ).toBeUndefined();

  const html = await project({
    "index.html": `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`,
  });
  const other = await project({
    "index.html": `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`,
  });
  const result = await scanWorkspaceIcons(html, {
    beforeOpen: async (path) => {
      await rm(path);
      await symlink(join(other, "index.html"), path);
    },
  });
  expect(result.candidates).toEqual([]);
});

test("svg content is checked whole and must be well formed", async () => {
  const svg = (inner: string, attributes = 'xmlns="http://www.w3.org/2000/svg"') =>
    Buffer.from(`<svg ${attributes}>${inner}</svg>`);
  const accepted = [
    svg(`<desc>${"x".repeat(70_000)}</desc><rect/>`),
    svg('<!-- a > b --><g id="a>b"><path d="M0 0"/></g><![CDATA[ <x> ]]><?pi x?>'),
    Buffer.from(
      '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd" [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg"/>',
    ),
  ];
  for (const bytes of accepted)
    expect(normalizeIconBytes(bytes, "svg", DECODE)?.extension).toBe("svg");
  const rejected = [
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><g></h></svg>'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg><svg/>'),
    Buffer.from('<svg a="1><g/></svg>'),
    Buffer.from("<html><svg/></html>"),
  ];
  for (const bytes of rejected) expect(normalizeIconBytes(bytes, "svg", DECODE)).toBeUndefined();
});

test("a <!-- inside an attribute and link text inside script or style are handled", async () => {
  const link = `<link title="<!--" rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`;
  const real = await project({ "index.html": `<head>${link}</head>` });
  expect(paths((await scanWorkspaceIcons(real)).candidates)).toEqual(["index.html#icon"]);
  const fake = await project({
    "index.html": [
      `<script>const t = '<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">';</script>`,
      `<style>/* <link rel="apple-touch-icon" href="/a.png"> */</style>`,
      "<!-- done -->",
    ].join("\n"),
    "public/a.png": pngOf(8, 8),
  });
  expect((await scanWorkspaceIcons(fake)).candidates).toEqual([]);
  const after = await project({
    "index.html": `<script>x</script>${link}`,
  });
  expect(paths((await scanWorkspaceIcons(after)).candidates)).toEqual(["index.html#icon"]);
});

function adam7Png(): Buffer {
  return makePng(1, 1, { interlace: 1, raw: Buffer.from([0, 255, 0, 0, 255]) });
}

test("an interlaced png favicon is a candidate and a damaged one is not", async () => {
  const good = adam7Png();
  const root = await project({
    "index.html": `<link rel="icon" href="data:image/png;base64,${good.toString("base64")}">`,
  });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual(["index.html#icon"]);
  const damaged = Buffer.from(good);
  damaged[damaged.length - 20] = damaged[damaged.length - 20]! ^ 0xff;
  const broken = await project({
    "index.html": `<link rel="icon" href="data:image/png;base64,${damaged.toString("base64")}">`,
  });
  expect((await scanWorkspaceIcons(broken)).candidates).toEqual([]);
});

test("a FIFO named like an icon or index.html does not block the scan", async () => {
  test.setTimeout(20_000);
  const root = await project({ "public/other.txt": "" });
  execFileSync("mkfifo", [join(root, "index.html")]);
  execFileSync("mkfifo", [join(root, "public", "favicon.png")]);
  const started = Date.now();
  expect((await scanWorkspaceIcons(root)).candidates).toEqual([]);
  expect(
    await normalizeIcon(join(root, "public", "favicon.png"), { ...DECODE, containedIn: root }),
  ).toBe(undefined);
  const linked = await project({ "index.html": '<link rel="icon" href="/icon.png">' });
  execFileSync("mkfifo", [join(linked, "icon.png")]);
  expect((await scanWorkspaceIcons(linked)).candidates).toEqual([]);
  expect(Date.now() - started).toBeLessThan(5_000);
});

test("a link tag cut off by the end of the file is not used", async () => {
  const href = `data:image/svg+xml,${encodeURIComponent(SVG)}`;
  for (const html of [`<link rel="icon" href="${href}"`, `<link rel="icon" href="${href}`]) {
    expect((await scanWorkspaceIcons(await project({ "index.html": html }))).candidates).toEqual(
      [],
    );
  }
});

test("png data without image data or an end chunk is not a candidate", async () => {
  const uri = (bytes: Buffer) =>
    `<link rel="icon" href="data:image/png;base64,${bytes.toString("base64")}">`;
  const full = pngOf(8, 8);
  const noEnd = full.subarray(0, full.length - 12);
  for (const bad of [makePng(8, 8, { idat: Buffer.alloc(0) }), noEnd]) {
    expect(
      (await scanWorkspaceIcons(await project({ "index.html": uri(bad) }))).candidates,
    ).toEqual([]);
  }
  const root = await project({ "index.html": `${uri(noEnd)}\n${uri(adam7Png())}` });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual(["index.html#icon-2"]);
});

test("an svg element with a repeated attribute is rejected", async () => {
  const svg = (attributes: string) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${attributes}/>`);
  expect(normalizeIconBytes(svg('width="1" width="2"'), "svg", DECODE)).toBeUndefined();
  expect(normalizeIconBytes(svg('xmlns:a="x" a:b="1" a:b="2"'), "svg", DECODE)).toBeUndefined();
  expect(normalizeIconBytes(svg('href="1" xlink:href="2"'), "svg", DECODE)?.extension).toBe("svg");
});

const pngLink = (bytes: Buffer, rel = "icon") =>
  `<link rel="${rel}" href="data:image/png;base64,${bytes.toString("base64")}">`;
const svgLink = (svg: string, rel = "icon") =>
  `<link rel="${rel}" href="data:image/svg+xml,${encodeURIComponent(svg)}">`;

test("a compression bomb in index.html is listed without inflating it", async () => {
  test.setTimeout(60_000);
  // 16384x16384 needs about 2.8 MB of base64, over the 1 MiB index.html limit; 8192x8192 fits.
  const bomb = await bombPng(8_192, 0);
  expect(bomb.length).toBeLessThan(4 * 1024 * 1024);
  const root = await project({ "index.html": pngLink(bomb) });
  const histogram = monitorEventLoopDelay({ resolution: 5 });
  histogram.enable();
  const rssBefore = process.memoryUsage().rss;
  const result = await scanWorkspaceIcons(root);
  histogram.disable();
  expect(paths(result.candidates)).toEqual(["index.html#icon"]);
  expect(histogram.max / 1e6).toBeLessThan(100);
  expect((process.memoryUsage().rss - rssBefore) / 1024 / 1024).toBeLessThan(100);
});

test("every inline declaration is listed in order", async () => {
  const truncated = SVG.slice(0, -6);
  const root = await project({
    "index.html": [
      pngLink(badFilterPng(32, 32)),
      svgLink(truncated),
      svgLink(SVG),
      pngLink(pngOf(32, 32), "apple-touch-icon"),
    ].join("\n"),
  });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual([
    "index.html#apple-touch-icon",
    "index.html#icon",
    "index.html#icon-3",
  ]);
});

test("same rank inline candidates keep document order", async () => {
  const root = await project({
    "index.html": Array.from({ length: 11 }, () => svgLink(SVG)).join("\n"),
  });
  const names = paths((await scanWorkspaceIcons(root)).candidates);
  expect(names[0]).toBe("index.html#icon");
  expect(names.slice(1)).toEqual(Array.from({ length: 10 }, (_, n) => `index.html#icon-${n + 2}`));
});

test("svg and index.html files over 1 MiB are skipped", async () => {
  const padded = (bytes: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg"><desc>${"x".repeat(bytes)}</desc></svg>`;
  const big = await project({ "public/favicon.svg": padded(1_500_000) });
  expect((await scanWorkspaceIcons(big)).candidates).toEqual([]);
  const small = await project({ "public/favicon.svg": padded(900 * 1024) });
  expect(paths((await scanWorkspaceIcons(small)).candidates)).toEqual(["public/favicon.svg"]);

  const bigHtml = await project({
    "index.html": `${svgLink(SVG)}<!-- ${"x".repeat(1_500_000)} -->`,
  });
  expect((await scanWorkspaceIcons(bigHtml)).candidates).toEqual([]);
  const smallHtml = await project({
    "index.html": `${svgLink(SVG)}<!-- ${"x".repeat(900 * 1024)} -->`,
  });
  expect(paths((await scanWorkspaceIcons(smallHtml)).candidates)).toEqual(["index.html#icon"]);
  const bigInline = await project({ "index.html": svgLink(padded(1_500_000)) });
  expect((await scanWorkspaceIcons(bigInline)).candidates).toEqual([]);
  const linkedBrand = '<link rel="icon" href="/brand.svg">';
  const bigLinked = await project({ "index.html": linkedBrand, "brand.svg": padded(1_500_000) });
  expect((await scanWorkspaceIcons(bigLinked)).candidates).toEqual([]);
  const smallLinked = await project({
    "index.html": linkedBrand,
    "brand.svg": padded(900 * 1024),
  });
  expect(paths((await scanWorkspaceIcons(smallLinked)).candidates)).toEqual(["brand.svg"]);
});

function adam7Png8(): Buffer {
  // Adam7 pass sizes of an 8x8 image: (1x1) (1x1) (2x1) (2x2) (4x2) (4x4) (8x4).
  const passes = [
    [1, 1],
    [1, 1],
    [2, 1],
    [2, 2],
    [4, 2],
    [4, 4],
    [8, 4],
  ];
  const raw = Buffer.alloc(
    passes.reduce((sum, [w, h]) => sum + h! * (1 + w! * 4), 0),
    255,
  );
  let offset = 0;
  for (const [w, h] of passes) {
    for (let row = 0; row < h!; row += 1) {
      raw[offset] = 0;
      offset += 1 + w! * 4;
    }
  }
  return makePng(8, 8, { interlace: 1, raw });
}

/** Rewrites IHDR data and fixes the IHDR CRC, so only the changed value is wrong. */
function withIhdr(png: Buffer, write: (ihdr: Buffer) => void): Buffer {
  const copy = Buffer.from(png);
  write(copy.subarray(16, 29));
  copy.writeUInt32BE(crc32(copy.subarray(12, 29)), 29);
  return copy;
}

test("inline png data with a broken structure is not a candidate", async () => {
  const valid = pngOf(8, 8);
  const idatAt = 8 + 25;
  const badCrc = Buffer.from(valid);
  const idatLength = badCrc.readUInt32BE(idatAt);
  badCrc[idatAt + 8 + idatLength] = badCrc[idatAt + 8 + idatLength]! ^ 0xff;
  const noEnd = valid.subarray(0, valid.length - 12);
  const emptyIdat = makePng(8, 8, { idat: Buffer.alloc(0) });
  const textFirst = Buffer.concat([
    valid.subarray(0, 8),
    pngChunk("tEXt", Buffer.from("Comment\0x", "latin1")),
    valid.subarray(8),
  ]);
  const zeroWidth = withIhdr(valid, (ihdr) => ihdr.writeUInt32BE(0, 0));
  const interlace2 = withIhdr(valid, (ihdr) => {
    ihdr[12] = 2;
  });
  const broken = [badCrc, noEnd, emptyIdat, textFirst, zeroWidth, interlace2];
  const root = await project({
    "index.html": [...broken, valid, adam7Png8()].map((png) => pngLink(png)).join("\n"),
  });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual([
    "index.html#icon-7",
    "index.html#icon-8",
  ]);
  for (const png of broken) {
    const alone = await project({ "index.html": pngLink(png) });
    expect((await scanWorkspaceIcons(alone)).candidates).toEqual([]);
  }
});

test("the depth and file size limits still hold", async () => {
  const tooBig = Buffer.alloc(5 * 1024 * 1024 + 1, 1);
  const root = await project({
    "a/b/c/d/e/f/favicon.png": pngOf(8, 8),
    "a/b/c/d/e/f/g/favicon.png": pngOf(8, 8),
    "public/favicon.png": tooBig,
    "big.png": tooBig,
    "index.html": '<link rel="icon" href="/big.png">',
  });
  expect(paths((await scanWorkspaceIcons(root)).candidates)).toEqual(["a/b/c/d/e/f/favicon.png"]);
});

test("relative and root-relative links resolve", async () => {
  const root = await project({
    "public/index.html": '<link rel="icon" href="img/mark.png">',
    "public/img/mark.png": pngOf(8, 8),
    "index.html": '<link rel="icon" href="/brand.png">',
    "brand.png": pngOf(8, 8),
    "public/brand.png": pngOf(8, 8),
  });
  const found = paths((await scanWorkspaceIcons(root)).candidates);
  expect(found).toContain("public/img/mark.png");
  expect(found).toContain("brand.png");
  expect(found).not.toContain("public/brand.png");
});

test("a failing index.html or Contents.json read makes the scan incomplete", async () => {
  const set = "App/Assets.xcassets/AppIcon.appiconset";
  const root = await project({
    "build/icon.png": pngOf(8, 8),
    "index.html": svgLink(SVG),
    [`${set}/Contents.json`]: JSON.stringify({
      images: [{ size: "1024x1024", scale: "1x", filename: "icon-1024.png" }],
    }),
    [`${set}/icon-1024.png`]: pngOf(1024, 1024),
  });
  const failing = (name: string) => async (path: string) => {
    if (path.endsWith(`/${name}`)) throw Object.assign(new Error("EIO"), { code: "EIO" });
    return readFile(path);
  };
  const noHtml = await scanWorkspaceIcons(root, { readFile: failing("index.html") });
  expect(paths(noHtml.candidates)).toContain("build/icon.png");
  expect(paths(noHtml.candidates)).not.toContain("index.html#icon");
  expect(noHtml.incomplete).toBe(true);
  const noContents = await scanWorkspaceIcons(root, { readFile: failing("Contents.json") });
  expect(paths(noContents.candidates)).toContain("build/icon.png");
  expect(paths(noContents.candidates)).toContain("index.html#icon");
  expect(noContents.incomplete).toBe(true);
});
