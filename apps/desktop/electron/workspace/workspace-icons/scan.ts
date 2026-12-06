import { lstat, opendir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

export type WorkspaceIconKind =
  "appiconset" | "build-icon" | "apple-touch" | "android" | "favicon" | "logo";

export interface WorkspaceIconCandidate {
  /** Path relative to the project folder, with forward slashes. */
  readonly path: string;
  readonly absolutePath: string;
  /** Lower is better. */
  readonly rank: number;
  readonly kind: WorkspaceIconKind;
}

export interface WorkspaceIconScanOptions {
  readonly maxEntries?: number;
  readonly maxMilliseconds?: number;
  readonly maxDepth?: number;
  readonly maxFileBytes?: number;
  /** ICNS files can only be converted on macOS, so elsewhere they are not candidates. */
  readonly allowIcns?: boolean;
}

export const SCAN_MAX_ENTRIES = 5_000;
export const SCAN_MAX_MILLISECONDS = 2_000;
export const SCAN_MAX_DEPTH = 6;
export const SCAN_MAX_FILE_BYTES = 5 * 1024 * 1024;

const RANK: Record<WorkspaceIconKind, number> = {
  appiconset: 1,
  "build-icon": 2,
  "apple-touch": 3,
  android: 4,
  favicon: 5,
  logo: 6,
};

const IGNORED_DIRECTORIES = new Set([
  "node_modules",
  "pods",
  "carthage",
  "deriveddata",
  "dist",
  "out",
  "target",
  "vendor",
  "venv",
  "__pycache__",
  "coverage",
  "bower_components",
]);
const BUILD_ICON_DIRECTORIES = new Set(["build", "buildresources", "resources"]);
const ASSET_DIRECTORIES = new Set([
  "assets",
  "public",
  "static",
  "resources",
  "docs",
  "images",
  "img",
]);
const ANDROID_DENSITY = ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"];

export async function scanWorkspaceIcons(
  projectPath: string,
  options: WorkspaceIconScanOptions = {},
): Promise<WorkspaceIconCandidate[]> {
  const maxEntries = options.maxEntries ?? SCAN_MAX_ENTRIES;
  const deadline = Date.now() + (options.maxMilliseconds ?? SCAN_MAX_MILLISECONDS);
  const maxDepth = options.maxDepth ?? SCAN_MAX_DEPTH;
  const maxFileBytes = options.maxFileBytes ?? SCAN_MAX_FILE_BYTES;
  const allowIcns = options.allowIcns ?? process.platform === "darwin";
  const imageExtensions = new Set([
    "png",
    "jpg",
    "jpeg",
    "svg",
    "ico",
    ...(allowIcns ? ["icns"] : []),
  ]);

  const found: WorkspaceIconCandidate[] = [];
  let visited = 0;
  const budgetLeft = () => visited < maxEntries && Date.now() < deadline;

  const add = async (relative: string[], kind: WorkspaceIconKind, absolutePath: string) => {
    if (!(await isUsableFile(absolutePath, maxFileBytes))) return;
    found.push({ path: relative.join("/"), absolutePath, rank: RANK[kind], kind });
  };

  // Breadth first, so shallow project icons are seen before a deep tree can spend the budget.
  let level: {
    readonly relative: string[];
    readonly absolute: string;
    readonly shallow: boolean;
  }[] = [{ relative: [], absolute: projectPath, shallow: false }];
  for (let depth = 0; depth <= maxDepth && level.length > 0 && budgetLeft(); depth += 1) {
    const next: typeof level = [];
    for (const directory of level) {
      if (!budgetLeft()) break;
      let handle;
      try {
        handle = await opendir(directory.absolute);
      } catch {
        continue;
      }
      const directoryName = directory.relative[directory.relative.length - 1]?.toLowerCase() ?? "";
      const parentName = directory.relative[directory.relative.length - 2]?.toLowerCase() ?? "";
      try {
        for await (const entry of handle) {
          visited += 1;
          if (!budgetLeft()) break;
          const name = entry.name;
          const lower = name.toLowerCase();
          const relative = [...directory.relative, name];
          const absolute = join(directory.absolute, name);
          if (entry.isSymbolicLink()) continue;
          if (entry.isDirectory()) {
            if (name.startsWith(".") || IGNORED_DIRECTORIES.has(lower)) continue;
            if (lower.endsWith(".appiconset")) {
              const icon = await resolveAppIcon(absolute, maxFileBytes);
              if (icon) await add([...relative, icon], "appiconset", join(absolute, icon));
              continue;
            }
            // `build` mostly holds output; only its icon files and an `icons` folder are of interest.
            if (directory.shallow && lower !== "icons") continue;
            next.push({ relative, absolute, shallow: lower === "build" || directory.shallow });
            continue;
          }
          if (!entry.isFile()) continue;
          const dot = lower.lastIndexOf(".");
          const extension = dot < 0 ? "" : lower.slice(dot + 1);
          if (!imageExtensions.has(extension)) continue;
          const stem = dot < 0 ? lower : lower.slice(0, dot);
          const kind = classify({ stem, extension, directoryName, parentName, relative });
          if (kind) await add(relative, kind, absolute);
        }
      } finally {
        await handle.close().catch(() => undefined);
      }
    }
    level = next;
  }

  return rankCandidates(dedupeAndroidDensities(found));
}

function classify(input: {
  readonly stem: string;
  readonly extension: string;
  readonly directoryName: string;
  readonly parentName: string;
  readonly relative: readonly string[];
}): WorkspaceIconKind | undefined {
  const { stem, extension, directoryName, parentName } = input;
  const isTauriIcons = directoryName === "icons" && parentName === "src-tauri";
  const isBuildIcons = directoryName === "icons" && parentName === "build";
  if (stem === "icon" || stem === "app-icon") {
    if (BUILD_ICON_DIRECTORIES.has(directoryName) || isTauriIcons || isBuildIcons)
      return "build-icon";
  }
  if (isBuildIcons && /^\d+x\d+$/.test(stem) && extension === "png") return "build-icon";
  if (stem.startsWith("apple-touch-icon") && extension !== "ico") return "apple-touch";
  if (directoryName.startsWith("mipmap-") && stem === "ic_launcher" && extension === "png") {
    return "android";
  }
  if (stem === "favicon") return "favicon";
  if (/^(logo|icon)([-_@.]?[a-z0-9]+)?$/.test(stem) && extension !== "ico") {
    if (input.relative.length === 1 || ASSET_DIRECTORIES.has(directoryName)) return "logo";
  }
  return undefined;
}

function dedupeAndroidDensities(candidates: WorkspaceIconCandidate[]): WorkspaceIconCandidate[] {
  const best = new Map<string, WorkspaceIconCandidate>();
  const others: WorkspaceIconCandidate[] = [];
  for (const candidate of candidates) {
    if (candidate.kind !== "android") {
      others.push(candidate);
      continue;
    }
    const segments = candidate.path.split("/");
    const densityIndex = segments.findIndex((segment) => segment.startsWith("mipmap-"));
    const key = segments.slice(0, densityIndex).join("/");
    const current = best.get(key);
    if (!current || androidDensity(candidate.path) > androidDensity(current.path)) {
      best.set(key, candidate);
    }
  }
  return [...others, ...best.values()];
}

function androidDensity(path: string): number {
  const index = ANDROID_DENSITY.findIndex((density) => path.includes(`mipmap-${density}/`));
  return index;
}

function rankCandidates(candidates: WorkspaceIconCandidate[]): WorkspaceIconCandidate[] {
  return [...candidates].sort(
    (a, b) =>
      a.rank - b.rank ||
      a.path.split("/").length - b.path.split("/").length ||
      a.path.localeCompare(b.path),
  );
}

async function isUsableFile(absolutePath: string, maxFileBytes: number): Promise<boolean> {
  try {
    const info = await lstat(absolutePath);
    return info.isFile() && info.size > 0 && info.size <= maxFileBytes;
  } catch {
    return false;
  }
}

/** The largest image named by an AppIcon set's `Contents.json`, else its largest file. */
async function resolveAppIcon(setPath: string, maxFileBytes: number): Promise<string | undefined> {
  let best: { readonly filename: string; readonly pixels: number } | undefined;
  try {
    const contentsPath = join(setPath, "Contents.json");
    if (!(await isUsableFile(contentsPath, maxFileBytes))) throw new Error("no Contents.json");
    const contents = JSON.parse(await readFile(contentsPath, "utf8")) as unknown;
    const images = isRecord(contents) && Array.isArray(contents.images) ? contents.images : [];
    for (const image of images) {
      if (!isRecord(image) || typeof image.filename !== "string") continue;
      const filename = basename(image.filename);
      if (!/\.(png|jpe?g)$/i.test(filename)) continue;
      const pixels = pixelsOf(image.size, image.scale);
      if (best && pixels <= best.pixels) continue;
      if (await isUsableFile(join(setPath, filename), maxFileBytes)) best = { filename, pixels };
    }
  } catch {
    // Without a readable Contents.json the largest file by size is the best guess.
  }
  if (best) return best.filename;

  let largest: { readonly filename: string; readonly bytes: number } | undefined;
  try {
    const handle = await opendir(setPath);
    for await (const entry of handle) {
      if (!entry.isFile() || !/\.(png|jpe?g)$/i.test(entry.name)) continue;
      const info = await lstat(join(setPath, entry.name));
      if (info.isFile() && info.size <= maxFileBytes && (!largest || info.size > largest.bytes)) {
        largest = { filename: entry.name, bytes: info.size };
      }
    }
  } catch {
    return undefined;
  }
  return largest?.filename;
}

function pixelsOf(size: unknown, scale: unknown): number {
  const match = typeof size === "string" ? /^(\d+(?:\.\d+)?)x\d+/.exec(size) : null;
  const factor = typeof scale === "string" ? Number.parseFloat(scale) : 1;
  return (match ? Number.parseFloat(match[1]!) : 0) * (Number.isFinite(factor) ? factor : 1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
