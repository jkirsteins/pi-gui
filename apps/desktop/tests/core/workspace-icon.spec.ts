import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addWorkspaceViaIpc,
  chooseThreadGrouping,
  commitAllInGitRepo,
  createSessionViaIpc,
  getDesktopState,
  launchDesktop,
  makeGitWorkspace,
  makeUserDataDir,
  makeWorkspace,
  waitForWorkspaceByPath,
  writeTinyPng,
  type DesktopHarness,
} from "../helpers/electron-app";
import {
  badFilterPng,
  bombPng,
  deflateZeros,
  flatPng,
  makePng,
  noisyPng,
} from "../helpers/png-fixture";
import { pngSize } from "../../electron/workspace/workspace-icons/png";

interface IconHooks {
  workspaceIconScans?(): string[];
  setWorkspaceIconPick?(answer: string | null): void;
  workspaceIconsSettled?(): Promise<void>;
  normalizeWorkspaceIconProbe?(base64: string, extension: string): Promise<Probe>;
}

interface Probe {
  maxDelayMs: number;
  rssGrowthMb: number;
  icon: { extension: string; width: number; height: number } | null;
}

async function writeProjectFile(
  project: string,
  relative: string,
  contents?: string,
): Promise<void> {
  const target = join(project, relative);
  await mkdir(dirname(target), { recursive: true });
  if (contents === undefined) await writeTinyPng(target);
  else await writeFile(target, contents, "utf8");
}

function scans(harness: DesktopHarness): Promise<string[]> {
  return harness.electronApp.evaluate(() => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: IconHooks }).__PI_APP_TEST_HOOKS;
    if (!hooks?.workspaceIconScans) throw new Error("Workspace icon scan hook is unavailable");
    return hooks.workspaceIconScans();
  });
}

/** Waits for detection and the state refresh it causes, so the app is idle when the test quits it. */
function iconsSettled(harness: DesktopHarness): Promise<void> {
  return harness.electronApp.evaluate(async () => {
    const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: IconHooks }).__PI_APP_TEST_HOOKS;
    if (!hooks?.workspaceIconsSettled) throw new Error("Workspace icon settle hook is unavailable");
    await hooks.workspaceIconsSettled();
  });
}

async function closeApp(harness: DesktopHarness): Promise<void> {
  await iconsSettled(harness);
  await harness.close();
}

async function savedOutcome(
  userDataDir: string,
  project: string,
): Promise<{ status: string; sourcePath?: string } | undefined> {
  try {
    const saved = JSON.parse(await readFile(join(userDataDir, "workspace-icons.json"), "utf8")) as {
      entries: Record<string, { status: string; sourcePath?: string }>;
    };
    return saved.entries[project];
  } catch {
    return undefined;
  }
}

async function launchProject(
  userDataDir: string,
  project: string | undefined,
): Promise<{ harness: DesktopHarness; window: Page }> {
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: project ? [project] : [],
    testMode: "background",
  });
  const window = await harness.firstWindow();
  return { harness, window };
}

async function showFolderWithThread(window: Page, project: string, title?: string) {
  const workspace = await waitForWorkspaceByPath(window, project);
  await chooseThreadGrouping(window, "workspace");
  if (title) await createSessionViaIpc(window, project, title);
  return {
    workspace,
    row: window.locator(`.workspace-group[data-workspace-id="${workspace.id}"] .workspace-row`),
  };
}

function projectIcon(row: Locator): Locator {
  return row.locator(".workspace-row__project-icon");
}

async function expectIconLoaded(icon: Locator, deadline = Date.now() + 10_000): Promise<void> {
  const remaining = () => Math.max(1, deadline - Date.now());
  await expect(icon).toBeVisible({ timeout: remaining() });
  await expect
    .poll(() => icon.evaluate((image) => (image as HTMLImageElement).naturalWidth), {
      timeout: remaining(),
    })
    .toBeGreaterThan(0);
}

async function openWorkspaceMenu(window: Page, name: string) {
  await window.getByRole("button", { name: `Workspace actions for ${name}` }).click();
  return window.locator(".workspace-menu").last();
}

test("a detected icon appears before the name", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-before-name");
  await writeProjectFile(project, "build/icon.png");
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    const { row } = await showFolderWithThread(window, project, "Icon thread");
    const icon = projectIcon(row);
    await expectIconLoaded(icon);
    const box = (await icon.boundingBox())!;
    const name = (await row.locator(".workspace-row__name").boundingBox())!;
    expect(Math.round(box.width)).toBe(16);
    expect(Math.round(box.height)).toBe(16);
    expect(box.x + box.width).toBeLessThanOrEqual(name.x + 0.5);
    expect(name.x - (box.x + box.width)).toBeLessThanOrEqual(8);

    await row.locator(".workspace-row__select").click();
    await expect(row.locator(".workspace-row__select")).toHaveAttribute("aria-expanded", "false");
    await expect(icon).toBeVisible();
    expect(Math.round((await icon.boundingBox())!.width)).toBe(16);
  } finally {
    await closeApp(harness);
  }
});

test("a project without icons is unchanged", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-none");
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    const { workspace, row } = await showFolderWithThread(window, project, "Plain thread");
    await expect
      .poll(() => savedOutcome(userDataDir, workspace.id).then((entry) => entry?.status))
      .toBe("none");
    await expect(projectIcon(row)).toHaveCount(0);
    await expect(row.locator(".workspace-row__icon svg:visible")).toHaveCount(1);
    const state = await getDesktopState(window);
    expect(state.workspaces.find((entry) => entry.id === workspace.id)?.iconUrl).toBeUndefined();
    const columns = await row
      .locator(".workspace-row__select")
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length);
    expect(columns).toBe(1);
  } finally {
    await closeApp(harness);
  }
});

test("the empty page shows the icon above the name", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-empty-page");
  await writeProjectFile(project, "build/icon.png");
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    await waitForWorkspaceByPath(window, project);
    const panel = window.locator(".canvas--empty .empty-panel");
    const icon = panel.locator(".empty-panel__project-icon");
    await expectIconLoaded(icon);
    const iconBox = (await icon.boundingBox())!;
    const heading = (await panel.getByRole("heading", { name: "icon-empty-page" }).boundingBox())!;
    expect(Math.round(iconBox.width)).toBe(48);
    expect(Math.round(iconBox.height)).toBe(48);
    expect(iconBox.y + iconBox.height).toBeLessThanOrEqual(heading.y);
    expect(heading.y - (iconBox.y + iconBox.height)).toBeLessThanOrEqual(24);
  } finally {
    await closeApp(harness);
  }
});

test("the empty page of a project without an icon is unchanged", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-empty-none");
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    const workspace = await waitForWorkspaceByPath(window, project);
    await expect
      .poll(() => savedOutcome(userDataDir, workspace.id).then((entry) => entry?.status))
      .toBe("none");
    const panel = window.locator(".canvas--empty .empty-panel");
    await expect(panel.getByRole("heading", { name: "icon-empty-none" })).toBeVisible();
    await expect(panel.locator("img")).toHaveCount(0);
  } finally {
    await closeApp(harness);
  }
});

test("a worktree thread sits under its project's icon", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeGitWorkspace("icon-worktree");
  await writeProjectFile(project, "build/icon.png");
  await commitAllInGitRepo(project, "add icon");
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    const { workspace, row } = await showFolderWithThread(window, project);
    await expectIconLoaded(projectIcon(row));
    const rootIconUrl = (await getDesktopState(window)).workspaces.find(
      (entry) => entry.id === workspace.id,
    )?.iconUrl;
    expect(rootIconUrl).toBeTruthy();

    const menu = await openWorkspaceMenu(window, workspace.name);
    await menu.getByRole("button", { name: "Create permanent worktree" }).click();
    await expect
      .poll(async () => {
        const state = await getDesktopState(window);
        return state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)
          ?.rootWorkspaceId;
      })
      .toBe(workspace.id);
    const state = await getDesktopState(window);
    const worktree = state.workspaces.find((entry) => entry.id === state.selectedWorkspaceId)!;
    expect(worktree.iconUrl).toBe(rootIconUrl);
    await createSessionViaIpc(window, worktree.path, "Worktree thread");

    const holder = window.locator(".workspace-group", {
      has: window.locator(".session-row__select", { hasText: "Worktree thread" }),
    });
    await expect(holder.locator(".workspace-row__project-icon")).toHaveAttribute(
      "src",
      rootIconUrl!,
    );
    expect(await scans(harness)).toEqual([project]);
  } finally {
    await closeApp(harness);
  }
});

test("the icon survives a restart without a new scan", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-restart");
  await writeProjectFile(project, "build/icon.png");
  let launched = await launchProject(userDataDir, project);
  let iconUrl: string | undefined;
  try {
    const { workspace, row } = await showFolderWithThread(
      launched.window,
      project,
      "Restart thread",
    );
    await expectIconLoaded(projectIcon(row));
    iconUrl = (await getDesktopState(launched.window)).workspaces.find(
      (entry) => entry.id === workspace.id,
    )?.iconUrl;
    expect(await scans(launched.harness)).toEqual([project]);
  } finally {
    await closeApp(launched.harness);
  }

  launched = await launchProject(userDataDir, undefined);
  try {
    const { row } = await showFolderWithThread(launched.window, project);
    await expectIconLoaded(projectIcon(row));
    await expect(projectIcon(row)).toHaveAttribute("src", iconUrl!);
    expect(await scans(launched.harness)).toEqual([]);
  } finally {
    await closeApp(launched.harness);
  }
});

test("a project without icons is not scanned again on restart", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-none-restart");
  let launched = await launchProject(userDataDir, project);
  try {
    const { workspace } = await showFolderWithThread(launched.window, project, "No icon thread");
    await expect
      .poll(() => savedOutcome(userDataDir, workspace.id).then((entry) => entry?.status))
      .toBe("none");
    expect(await scans(launched.harness)).toEqual([project]);
  } finally {
    await closeApp(launched.harness);
  }

  launched = await launchProject(userDataDir, undefined);
  try {
    const { row } = await showFolderWithThread(launched.window, project);
    await expect(row.locator(".workspace-row__name")).toBeVisible();
    await expect(projectIcon(row)).toHaveCount(0);
    expect(await scans(launched.harness)).toEqual([]);
  } finally {
    await closeApp(launched.harness);
  }
});

test("deleting the source file keeps the stored icon", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-source-deleted");
  await writeProjectFile(project, "build/icon.png");
  let launched = await launchProject(userDataDir, project);
  try {
    const { row } = await showFolderWithThread(launched.window, project, "Deleted source thread");
    await expectIconLoaded(projectIcon(row));
    await rm(join(project, "build", "icon.png"));
    await expectIconLoaded(projectIcon(row));
  } finally {
    await closeApp(launched.harness);
  }

  launched = await launchProject(userDataDir, undefined);
  try {
    const { row } = await showFolderWithThread(launched.window, project);
    await expectIconLoaded(projectIcon(row));
    expect(await scans(launched.harness)).toEqual([]);
  } finally {
    await closeApp(launched.harness);
  }
});

test("hiding the icon persists", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-hide");
  await writeProjectFile(project, "build/icon.png");
  let launched = await launchProject(userDataDir, project);
  try {
    const { workspace, row } = await showFolderWithThread(launched.window, project, "Hide thread");
    await expectIconLoaded(projectIcon(row));
    const menu = await openWorkspaceMenu(launched.window, workspace.name);
    await expect(menu.getByRole("button", { name: "Detect icon again" })).toBeVisible();
    await menu.getByRole("button", { name: "Hide icon" }).click();
    await expect(projectIcon(row)).toHaveCount(0);
    expect((await savedOutcome(userDataDir, workspace.id))?.status).toBe("hidden");
  } finally {
    await closeApp(launched.harness);
  }

  launched = await launchProject(userDataDir, undefined);
  try {
    const { workspace, row } = await showFolderWithThread(launched.window, project);
    await expect(row.locator(".workspace-row__name")).toBeVisible();
    await expect(projectIcon(row)).toHaveCount(0);
    expect(await scans(launched.harness)).toEqual([]);
    const menu = await openWorkspaceMenu(launched.window, workspace.name);
    await expect(menu.getByRole("button", { name: "Hide icon" })).toHaveCount(0);
  } finally {
    await closeApp(launched.harness);
  }
});

test("detecting again picks up a new icon", async () => {
  test.setTimeout(120_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-redetect");
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    const { workspace, row } = await showFolderWithThread(window, project, "Redetect thread");
    await expect
      .poll(() => savedOutcome(userDataDir, workspace.id).then((entry) => entry?.status))
      .toBe("none");
    await expect(projectIcon(row)).toHaveCount(0);

    await writeProjectFile(project, "public/favicon.png");
    const menu = await openWorkspaceMenu(window, workspace.name);
    await menu.getByRole("button", { name: "Detect icon again" }).click();
    await expectIconLoaded(projectIcon(row));
    expect(await scans(harness)).toEqual([project, project]);
  } finally {
    await closeApp(harness);
  }
});

test("the model's pick decides among several icons", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-model-pick");
  await writeProjectFile(project, "build/icon.png");
  await writeProjectFile(project, "docs/logo.png");
  const { harness, window } = await launchProject(userDataDir, undefined);
  try {
    await harness.electronApp.evaluate(() => {
      const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: IconHooks }).__PI_APP_TEST_HOOKS;
      hooks!.setWorkspaceIconPick!("docs/logo.png");
    });
    await addWorkspaceViaIpc(window, project);
    const workspace = await waitForWorkspaceByPath(window, project);
    await expect
      .poll(() => savedOutcome(userDataDir, workspace.id).then((entry) => entry?.sourcePath))
      .toBe("docs/logo.png");
  } finally {
    await closeApp(harness);
  }
});

test("a scripted SVG is shown inertly", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-scripted-svg");
  await writeProjectFile(
    project,
    "public/favicon.svg",
    [
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="16" height="16" onload="window.__iconScriptRan = true">',
      "<script>window.__iconScriptRan = true;</script>",
      '<image href="https://example.invalid/x.png" width="16" height="16"/>',
      '<rect width="16" height="16" fill="red"/>',
      "</svg>",
    ].join(""),
  );
  const { harness, window } = await launchProject(userDataDir, undefined);
  const requested: string[] = [];
  window.on("request", (request) => requested.push(request.url()));
  try {
    await addWorkspaceViaIpc(window, project);
    const { row } = await showFolderWithThread(window, project, "Svg thread");
    await expectIconLoaded(projectIcon(row));
    await expect(projectIcon(row)).toHaveAttribute("src", /^pi-workspace-icon:\/\/icon\//);
    expect(
      await window.evaluate(() => (window as { __iconScriptRan?: boolean }).__iconScriptRan),
    ).toBeUndefined();
    expect(requested.filter((url) => url.includes("example.invalid"))).toEqual([]);
  } finally {
    await closeApp(harness);
  }
});

test("an inline svg icon is shown inertly", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-inline-svg");
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="16" height="16" onload="window.__iconScriptRan = true">',
    "<script>window.__iconScriptRan = true;</script>",
    '<image href="https://example.invalid/x.png" width="16" height="16"/>',
    '<rect width="16" height="16" fill="red"/>',
    "</svg>",
  ].join("");
  await writeProjectFile(
    project,
    "index.html",
    `<html><head><link rel="icon" href="data:image/svg+xml,${encodeURIComponent(svg)}"></head></html>`,
  );
  const { harness, window } = await launchProject(userDataDir, undefined);
  const requested: string[] = [];
  window.on("request", (request) => requested.push(request.url()));
  try {
    await addWorkspaceViaIpc(window, project);
    const deadline = Date.now() + 10_000;
    const { row } = await showFolderWithThread(window, project, "Inline svg thread");
    await expectIconLoaded(projectIcon(row), deadline);
    await expect(projectIcon(row)).toHaveAttribute("src", /^pi-workspace-icon:\/\/icon\//);
    expect(
      await window.evaluate(() => (window as { __iconScriptRan?: boolean }).__iconScriptRan),
    ).toBeUndefined();
    expect(requested.filter((url) => url.includes("example.invalid"))).toEqual([]);
  } finally {
    await closeApp(harness);
  }
});

function probe(harness: DesktopHarness, bytes: Buffer, extension: string): Promise<Probe> {
  return harness.electronApp.evaluate(
    (_electron, input) => {
      const hooks = (globalThis as { __PI_APP_TEST_HOOKS?: IconHooks }).__PI_APP_TEST_HOOKS;
      if (!hooks?.normalizeWorkspaceIconProbe) throw new Error("Icon probe hook is unavailable");
      return hooks.normalizeWorkspaceIconProbe(input.base64, input.extension);
    },
    { base64: bytes.toString("base64"), extension },
  );
}

async function jpegOf(harness: DesktopHarness, png: Buffer): Promise<Buffer> {
  const base64 = await harness.electronApp.evaluate(({ nativeImage }, input) => {
    return nativeImage
      .createFromBuffer(Buffer.from(input, "base64"))
      .toJPEG(100)
      .toString("base64");
  }, png.toString("base64"));
  return Buffer.from(base64, "base64");
}

function setJpegSize(jpeg: Buffer, width: number, height: number): Buffer {
  const copy = Buffer.from(jpeg);
  for (let offset = 2; offset + 9 < copy.length;) {
    const marker = copy[offset + 1]!;
    if (marker >= 0xc0 && marker <= 0xc2) {
      copy.writeUInt16BE(height, offset + 5);
      copy.writeUInt16BE(width, offset + 7);
      return copy;
    }
    offset += 2 + copy.readUInt16BE(offset + 2);
  }
  throw new Error("no frame header");
}

async function launchForProbe(): Promise<DesktopHarness> {
  return launchDesktop(await makeUserDataDir(), { initialWorkspaces: [], testMode: "background" });
}

test("a 1024 pixel icon normalizes without blocking the app", async () => {
  test.setTimeout(90_000);
  const harness = await launchForProbe();
  try {
    const png = noisyPng(1024);
    expect(png.length).toBeGreaterThan(2 * 1024 * 1024);
    expect(png.length).toBeLessThan(5 * 1024 * 1024);
    const jpeg = await jpegOf(harness, png);
    const ico = Buffer.alloc(6 + 16 + png.length);
    ico.writeUInt16LE(1, 2);
    ico.writeUInt16LE(1, 4);
    ico.writeUInt32LE(png.length, 6 + 8);
    ico.writeUInt32LE(22, 6 + 12);
    png.copy(ico, 22);
    for (const [bytes, extension] of [
      [png, "png"],
      [jpeg, "jpg"],
      [ico, "ico"],
    ] as const) {
      const result = await probe(harness, bytes, extension);
      const label = `${extension} ${JSON.stringify(result)}`;
      expect(result.icon?.extension, label).toBe("png");
      expect(result.icon!.width, label).toBeLessThanOrEqual(128);
      expect(result.icon!.height, label).toBeLessThanOrEqual(128);
      expect(result.maxDelayMs, label).toBeLessThan(100);
    }
  } finally {
    await harness.close();
  }
});

test("an oversized image is rejected before decoding", async () => {
  test.setTimeout(120_000);
  const harness = await launchForProbe();
  try {
    const rowBytes = 1 + 8000 * 4;
    const huge = makePng(8000, 8000, { idat: await deflateZeros(rowBytes * 8000) });
    expect(huge.length).toBeLessThan(400 * 1024);
    const jpeg = setJpegSize(await jpegOf(harness, flatPng(64, 64)), 8000, 8000);
    for (const [bytes, extension] of [
      [huge, "png"],
      [jpeg, "jpg"],
    ] as const) {
      const result = await probe(harness, bytes, extension);
      expect(result.icon, extension).toBeNull();
      expect(result.maxDelayMs, extension).toBeLessThan(100);
    }
  } finally {
    await harness.close();
  }
});

test("a compression bomb is not inflated", async () => {
  test.setTimeout(180_000);
  const harness = await launchForProbe();
  try {
    const first = await probe(harness, await bombPng(16_384, 0), "png");
    expect(first.icon).toBeNull();
    const second = await probe(harness, await bombPng(1024, 1024 * 1024 * 1024), "png");
    if (second.icon) {
      expect(second.icon.extension).toBe("png");
      expect(second.icon.width).toBeLessThanOrEqual(128);
      expect(second.icon.height).toBeLessThanOrEqual(128);
    }
    for (const result of [first, second]) {
      expect(result.maxDelayMs).toBeLessThan(100);
      expect(result.rssGrowthMb).toBeLessThan(100);
    }
  } finally {
    await harness.close();
  }
});

async function fileListing(directory: string): Promise<string[]> {
  const names = (await readdir(directory, { recursive: true })).sort();
  return Promise.all(
    names.map(async (name) => {
      const info = await stat(join(directory, name));
      const content = info.isFile()
        ? createHash("sha256")
            .update(await readFile(join(directory, name)))
            .digest("hex")
        : "";
      return `${name} ${info.size} ${info.mtimeMs} ${content}`;
    }),
  );
}

test("a raster icon is stored as a small PNG", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-raster-small");
  await mkdir(join(project, "build"), { recursive: true });
  await writeFile(join(project, "build", "icon.png"), noisyPng(1024));
  const before = await fileListing(project);
  const { harness, window } = await launchProject(userDataDir, project);
  try {
    const { workspace, row } = await showFolderWithThread(window, project, "Raster thread");
    await expectIconLoaded(projectIcon(row));
    const entry = await savedOutcome(userDataDir, workspace.id);
    expect(entry?.sourcePath).toBe("build/icon.png");
    const files = await readdir(join(userDataDir, "workspace-icons"));
    expect(files).toHaveLength(1);
    const size = pngSize(await readFile(join(userDataDir, "workspace-icons", files[0]!)));
    expect(size).toBeDefined();
    expect(size!.width).toBeLessThanOrEqual(128);
    expect(size!.height).toBeLessThanOrEqual(128);
    expect(await fileListing(project)).toEqual(before);
  } finally {
    await closeApp(harness);
  }
});

test("a broken first inline icon does not hide a later one", async () => {
  test.setTimeout(90_000);
  const userDataDir = await makeUserDataDir();
  const project = await makeWorkspace("icon-broken-first");
  const link = (bytes: Buffer) =>
    `<link rel="icon" href="data:image/png;base64,${bytes.toString("base64")}">`;
  await writeProjectFile(
    project,
    "index.html",
    `<html><head>${link(badFilterPng(32, 32))}\n${link(flatPng(32, 32))}</head></html>`,
  );
  const { harness, window } = await launchProject(userDataDir, undefined);
  try {
    await addWorkspaceViaIpc(window, project);
    const deadline = Date.now() + 10_000;
    const { workspace, row } = await showFolderWithThread(window, project, "Broken first thread");
    await expectIconLoaded(projectIcon(row), deadline);
    const entry = await savedOutcome(userDataDir, workspace.id);
    expect(entry?.sourcePath).toBe("index.html#icon-2");
    const files = await readdir(join(userDataDir, "workspace-icons"));
    expect(files).toHaveLength(1);
    expect(pngSize(await readFile(join(userDataDir, "workspace-icons", files[0]!)))).toEqual({
      width: 32,
      height: 32,
    });
  } finally {
    await closeApp(harness);
  }
});
