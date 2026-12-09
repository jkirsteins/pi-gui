import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdir, mkdtemp, opendir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import {
  normalizeIcon,
  normalizeIconBytes,
} from "../../electron/workspace/workspace-icons/normalize";
import { flatPng, pngChunk, stubDecodeRaster } from "../helpers/png-fixture";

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
  const candidates = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual([`${set}/icon-1024.png`]);
});

test("electron and web icons are found", async () => {
  const root = await project({ "build/icon.png": "png", "public/favicon.svg": "<svg/>" });
  expect(paths(await scanWorkspaceIcons(root)).sort()).toEqual([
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
  const candidates = await scanWorkspaceIcons(root);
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
  expect(await scanWorkspaceIcons(root)).toEqual([]);
});

test("a huge folder does not stall the scan", async () => {
  const root = await project({ "public/favicon.png": "png" });
  await mkdir(join(root, "bulk"));
  await Promise.all(
    Array.from({ length: 20_000 }, (_, index) =>
      writeFile(join(root, "bulk", `f${index}.txt`), ""),
    ),
  );
  let entries = 0;
  const countingOpen = async (path: string) => {
    const handle = await opendir(path);
    const iterate = handle[Symbol.asyncIterator].bind(handle);
    return Object.assign(handle, {
      async *[Symbol.asyncIterator]() {
        for await (const entry of iterate()) {
          entries += 1;
          yield entry;
        }
      },
    });
  };
  await expect(scanWorkspaceIcons(root, { openDirectory: countingOpen })).resolves.toBeInstanceOf(
    Array,
  );
  expect(entries).toBeGreaterThan(0);
  expect(entries).toBeLessThanOrEqual(5_000);

  const set = "App/Assets.xcassets/AppIcon.appiconset";
  const appIcons = await project(
    Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${set}/icon-${i}.png`, "png"])),
  );
  entries = 0;
  await scanWorkspaceIcons(appIcons, { openDirectory: countingOpen, maxEntries: 5 });
  expect(entries).toBeLessThanOrEqual(5);

  // Two sibling sets: the budget must also hold after an inner walk spends the last slot.
  const siblings = await project(
    Object.fromEntries(
      ["One", "Two"].flatMap((name) =>
        Array.from({ length: 12 }, (_, i) => [
          `App/Assets.xcassets/${name}.appiconset/icon-${i}.png`,
          "png",
        ]),
      ),
    ),
  );
  entries = 0;
  await scanWorkspaceIcons(siblings, { openDirectory: countingOpen, maxEntries: 5 });
  expect(entries).toBeLessThanOrEqual(5);
});

test("files over the size limit are ignored", async () => {
  const root = await project({ "build/icon.png": "x".repeat(64) });
  expect(await scanWorkspaceIcons(root, { maxFileBytes: 16 })).toEqual([]);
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
  return await scanWorkspaceIcons(root, { allowIcns: false });
}

test("a single candidate is used without a model request", async () => {
  const root = await project({ "build/icon.png": "png" });
  const picker = fakePicker("build/icon.png");
  const chosen = await chooseWorkspaceIcons(await scanWorkspaceIcons(root), {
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
  expect(await scanWorkspaceIcons(root)).toEqual([]);

  const plain = await project({
    [`${set}/Contents.json`]: JSON.stringify({
      images: [{ size: "1024x1024", scale: "1x", filename: "icon.png" }],
    }),
  });
  await symlink(join(outside, "private.png"), join(plain, set, "icon.png"));
  expect(await scanWorkspaceIcons(plain)).toEqual([]);

  // Regular in-project images: the outside manifest would choose small.png, while without a
  // readable manifest the largest file, big.png, is chosen. big.png proves the manifest was ignored.
  const manifest = join(outside, "Manifest.json");
  await writeFile(
    manifest,
    JSON.stringify({ images: [{ size: "1024x1024", scale: "1x", filename: "small.png" }] }),
  );
  const chosen = await project({
    [`${set}/small.png`]: "png",
    [`${set}/big.png`]: "png".repeat(100),
  });
  await symlink(manifest, join(chosen, set, "Contents.json"));
  expect(paths(await scanWorkspaceIcons(chosen))).toEqual([`${set}/big.png`]);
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
  const candidates = await scanWorkspaceIcons(root);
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
  expect(await scanWorkspaceIcons(root)).toEqual([]);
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
  const candidates = await scanWorkspaceIcons(root);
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
  const candidates = await scanWorkspaceIcons(root);
  expect(paths(candidates)).toEqual(["public/index.html#icon"]);
  expect(candidates[0]!.inline?.extension).toBe("png");
  expect(candidates[0]!.inline?.bytes.equals(tinyPng())).toBe(true);
});

test("a base64 svg favicon is found", async () => {
  const root = await project({
    "index.html": `<link rel="icon" href="data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}">`,
  });
  const candidates = await scanWorkspaceIcons(root);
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
  const candidates = await scanWorkspaceIcons(root);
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
      ].join("\n"),
    );
    expect(await scanWorkspaceIcons(root)).toEqual([]);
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
  expect(paths(await scanWorkspaceIcons(root))).toEqual([
    "web/apple-touch-icon.png",
    "index.html#icon",
    "static/favicon.png",
    "assets/logo.png",
  ]);
});

test("an index.html reached through a symlinked folder is not read", async () => {
  const outside = await project({
    "index.html": `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`,
  });
  const root = await project({});
  await symlink(outside, join(root, "public"));
  expect(await scanWorkspaceIcons(root)).toEqual([]);
});

test("icon links with a > inside a quoted attribute are found and commented ones are not", async () => {
  const link = (extra: string) =>
    `<link title="Brand > icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}" rel="${extra}">`;
  const root = await project({
    "index.html": `<!-- ${link("icon")} -->\n${link("apple-touch-icon")}`,
  });
  expect(paths(await scanWorkspaceIcons(root))).toEqual(["index.html#apple-touch-icon"]);
  const second = await project({ "index.html": `<!--\n<link rel="icon" href="/a.png">\n` });
  expect(await scanWorkspaceIcons(second)).toEqual([]);
  const third = await project({ "index.html": `<!-- x -->${link("icon")}` });
  expect(paths(await scanWorkspaceIcons(third))).toEqual(["index.html#icon"]);
});

test("a <!-- inside an attribute and link text inside script or style are handled", async () => {
  const link = `<link title="<!--" rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">`;
  const real = await project({ "index.html": `<head>${link}</head>` });
  expect(paths(await scanWorkspaceIcons(real))).toEqual(["index.html#icon"]);
  const fake = await project({
    "index.html": [
      `<script>const t = '<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">';</script>`,
      `<style>/* <link rel="apple-touch-icon" href="/a.png"> */</style>`,
      "<!-- done -->",
    ].join("\n"),
    "public/a.png": pngOf(8, 8),
  });
  expect(await scanWorkspaceIcons(fake)).toEqual([]);
  const after = await project({
    "index.html": `<script>x</script>${link}`,
  });
  expect(paths(await scanWorkspaceIcons(after))).toEqual(["index.html#icon"]);
});

test("a FIFO named like an icon or index.html does not block the scan", async () => {
  const root = await project({ "public/other.txt": "" });
  execFileSync("mkfifo", [join(root, "index.html")]);
  execFileSync("mkfifo", [join(root, "public", "favicon.png")]);
  expect(await scanWorkspaceIcons(root)).toEqual([]);
  expect(await normalizeIcon(root, "public/favicon.png", DECODE)).toBe(undefined);
  const linked = await project({ "index.html": '<link rel="icon" href="/icon.png">' });
  execFileSync("mkfifo", [join(linked, "icon.png")]);
  expect(await scanWorkspaceIcons(linked)).toEqual([]);
});

test("a link tag cut off by the end of the file is not used", async () => {
  const href = `data:image/svg+xml,${encodeURIComponent(SVG)}`;
  for (const html of [`<link rel="icon" href="${href}"`, `<link rel="icon" href="${href}`]) {
    expect(await scanWorkspaceIcons(await project({ "index.html": html }))).toEqual([]);
  }
});

const pngLink = (bytes: Buffer, rel = "icon") =>
  `<link rel="${rel}" href="data:image/png;base64,${bytes.toString("base64")}">`;
const svgLink = (svg: string, rel = "icon") =>
  `<link rel="${rel}" href="data:image/svg+xml,${encodeURIComponent(svg)}">`;

test("every inline declaration is listed in order", async () => {
  const root = await project({
    "index.html": [
      '<link rel="icon" href="data:image/gif;base64,R0lGODlhAQABAAAAACw=">',
      svgLink(SVG),
      svgLink(SVG),
      pngLink(pngOf(32, 32), "apple-touch-icon"),
    ].join("\n"),
  });
  expect(paths(await scanWorkspaceIcons(root))).toEqual([
    "index.html#apple-touch-icon",
    "index.html#icon-2",
    "index.html#icon-3",
  ]);
});

test("same rank inline candidates keep document order", async () => {
  const root = await project({
    "index.html": Array.from({ length: 11 }, () => svgLink(SVG)).join("\n"),
  });
  const names = paths(await scanWorkspaceIcons(root));
  expect(names[0]).toBe("index.html#icon");
  expect(names.slice(1)).toEqual(Array.from({ length: 10 }, (_, n) => `index.html#icon-${n + 2}`));
});

test("svg and index.html files over 1 MiB are skipped", async () => {
  const padded = (bytes: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg"><desc>${"x".repeat(bytes)}</desc></svg>`;
  const big = await project({ "public/favicon.svg": padded(1_500_000) });
  expect(await scanWorkspaceIcons(big)).toEqual([]);
  const small = await project({ "public/favicon.svg": padded(900 * 1024) });
  expect(paths(await scanWorkspaceIcons(small))).toEqual(["public/favicon.svg"]);

  const bigHtml = await project({
    "index.html": `${svgLink(SVG)}<!-- ${"x".repeat(1_500_000)} -->`,
  });
  expect(await scanWorkspaceIcons(bigHtml)).toEqual([]);
  const smallHtml = await project({
    "index.html": `${svgLink(SVG)}<!-- ${"x".repeat(900 * 1024)} -->`,
  });
  expect(paths(await scanWorkspaceIcons(smallHtml))).toEqual(["index.html#icon"]);
  const bigInline = await project({ "index.html": svgLink(padded(1_500_000)) });
  expect(await scanWorkspaceIcons(bigInline)).toEqual([]);
  const linkedBrand = '<link rel="icon" href="/brand.svg">';
  const bigLinked = await project({ "index.html": linkedBrand, "brand.svg": padded(1_500_000) });
  expect(await scanWorkspaceIcons(bigLinked)).toEqual([]);
  const smallLinked = await project({
    "index.html": linkedBrand,
    "brand.svg": padded(900 * 1024),
  });
  expect(paths(await scanWorkspaceIcons(smallLinked))).toEqual(["brand.svg"]);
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
  expect(paths(await scanWorkspaceIcons(root))).toEqual(["a/b/c/d/e/f/favicon.png"]);
});

test("relative and root-relative links resolve", async () => {
  const root = await project({
    "public/index.html": '<link rel="icon" href="img/mark.png">',
    "public/img/mark.png": pngOf(8, 8),
    "index.html": '<link rel="icon" href="/brand.png">',
    "brand.png": pngOf(8, 8),
    "public/brand.png": pngOf(8, 8),
  });
  const found = paths(await scanWorkspaceIcons(root));
  expect(found).toContain("public/img/mark.png");
  expect(found).toContain("brand.png");
  expect(found).not.toContain("public/brand.png");
});

test("inline data is not judged by the scan", async () => {
  const valid = pngOf(8, 8);
  const broken = Buffer.from(valid);
  const idatLength = broken.readUInt32BE(33);
  broken[33 + 8 + idatLength] = broken[33 + 8 + idatLength]! ^ 0xff;
  const afterEnd = Buffer.concat([broken, pngChunk("tEXt", Buffer.from("late", "latin1"))]);
  const root = await project({
    "index.html": [
      pngLink(afterEnd),
      svgLink('<svg xmlns="http://www.w3.org/2000/svg"><g>'),
      svgLink("<p>no image</p>"),
      '<link rel="icon" href="data:image/png;base64,">',
    ].join("\n"),
  });
  expect(paths(await scanWorkspaceIcons(root))).toEqual(["index.html#icon", "index.html#icon-2"]);
});

test("symlinked icons, linked files and index.html are refused", async () => {
  const root = await project({
    "art/fav.png": pngOf(8, 8),
    "brand.txt": SVG,
    "site/page.html": svgLink(SVG),
    "index.html": '<link rel="icon" href="/brand.svg">',
  });
  await mkdir(join(root, "public"));
  await symlink(join(root, "art", "fav.png"), join(root, "public", "favicon.png"));
  await symlink(join(root, "brand.txt"), join(root, "brand.svg"));
  await symlink(join(root, "site", "page.html"), join(root, "public", "index.html"));
  expect(await scanWorkspaceIcons(root)).toEqual([]);

  const real = await project({ "public/favicon.png": pngOf(8, 8) });
  const viaLink = join(await mkdtemp(join(tmpdir(), "pi-icon-link-")), "project");
  await symlink(real, viaLink);
  expect(paths(await scanWorkspaceIcons(viaLink))).toEqual(["public/favicon.png"]);
});
