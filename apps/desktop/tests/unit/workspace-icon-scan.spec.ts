import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  chooseWorkspaceIcons,
  type WorkspaceIconPickRequest,
} from "../../electron/workspace/workspace-icons/choose";
import {
  scanWorkspaceIcons,
  type WorkspaceIconCandidate,
} from "../../electron/workspace/workspace-icons/scan";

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
  const started = Date.now();
  await expect(scanWorkspaceIcons(root)).resolves.toBeInstanceOf(Array);
  expect(Date.now() - started).toBeLessThan(3_000);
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
  return scanWorkspaceIcons(root, { allowIcns: false });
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
  const picker = fakePicker(null);
  const chosen = await chooseWorkspaceIcons(candidates, {
    projectName: "Wordlike",
    pick: picker.pick,
  });
  expect(paths(chosen)).toEqual(paths(candidates));
  const failing = await chooseWorkspaceIcons(candidates, {
    projectName: "Wordlike",
    pick: async () => {
      throw new Error("no model");
    },
  });
  expect(paths(failing)).toEqual(paths(candidates));
  expect(await chooseWorkspaceIcons(candidates, { projectName: "Wordlike" })).toHaveLength(3);
});
