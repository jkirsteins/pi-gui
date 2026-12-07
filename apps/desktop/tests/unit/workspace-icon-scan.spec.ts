import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { opendir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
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

async function project(files: Record<string, string>): Promise<string> {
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
