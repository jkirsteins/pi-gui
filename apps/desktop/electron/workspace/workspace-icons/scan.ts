import type { Dir, Stats } from "node:fs";
import { lstat, opendir, readFile, realpath } from "node:fs/promises";
import { readPinnedFile } from "./contained-file";
import { isPngStructureValid } from "./png";
import { isWellFormedSvg } from "./svg";
import { basename, dirname, join, relative as relativePath, sep } from "node:path";

export type WorkspaceIconKind =
  "appiconset" | "build-icon" | "apple-touch" | "android" | "declared" | "favicon" | "logo";

export interface WorkspaceIconCandidate {
  /** Path relative to the project folder, with forward slashes. */
  readonly path: string;
  readonly absolutePath: string;
  /** Lower is better. */
  readonly rank: number;
  readonly kind: WorkspaceIconKind;
  /** Set when the image is inlined in an HTML file; `absolutePath` is then that file. */
  readonly inline?: { readonly extension: "svg" | "png"; readonly bytes: Buffer };
  /** Position among the inline links of the same file, so equal ranks keep document order. */
  readonly order?: number;
}

export interface WorkspaceIconScanOptions {
  readonly maxEntries?: number;
  readonly maxDepth?: number;
  readonly maxFileBytes?: number;
  /** ICNS files can only be converted on macOS, so elsewhere they are not candidates. */
  readonly allowIcns?: boolean;
  /** Opens a folder for listing; tests replace it to simulate read errors. */
  readonly openDirectory?: (path: string) => Promise<Dir>;
  /** Looks up a file without following symlinks; tests replace it to simulate read errors. */
  readonly statFile?: (path: string) => Promise<Stats>;
  /** Runs between the containment check and the open of an index.html; tests use it to swap it. */
  readonly beforeOpen?: (path: string) => Promise<void>;
  /** Reads index.html and AppIcon Contents.json files; tests replace it to simulate read errors. */
  readonly readFile?: (path: string) => Promise<Buffer>;
}

export interface WorkspaceIconScanResult {
  readonly candidates: WorkspaceIconCandidate[];
  /** True when a read failed for a reason that may go away, so the result may be missing icons. */
  readonly incomplete: boolean;
}

export const SCAN_MAX_ENTRIES = 5_000;
export const SCAN_MAX_DEPTH = 6;
export const SCAN_MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Text checks (SVG, HTML) read every byte, so their input stays small. */
export const SCAN_MAX_TEXT_BYTES = 1024 * 1024;

const RANK: Record<WorkspaceIconKind, number> = {
  appiconset: 1,
  "build-icon": 2,
  "apple-touch": 3,
  android: 4,
  declared: 5,
  favicon: 6,
  logo: 7,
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
): Promise<WorkspaceIconScanResult> {
  const maxEntries = options.maxEntries ?? SCAN_MAX_ENTRIES;
  const openDirectory = options.openDirectory ?? opendir;
  const statFile = options.statFile ?? lstat;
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
  let incomplete = false;
  const budgetLeft = () => visited < maxEntries;
  const noteError = (error: unknown) => {
    if (!isStableReadError(error)) incomplete = true;
  };

  const usable = (absolutePath: string) =>
    isUsableFile(
      absolutePath,
      absolutePath.toLowerCase().endsWith(".svg")
        ? Math.min(maxFileBytes, SCAN_MAX_TEXT_BYTES)
        : maxFileBytes,
      statFile,
      noteError,
    );

  const add = async (relative: string[], kind: WorkspaceIconKind, absolutePath: string) => {
    if (!(await usable(absolutePath))) return;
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
        handle = await openDirectory(directory.absolute);
      } catch (error) {
        if (directory.relative.length === 0) incomplete = true;
        else noteError(error);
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
              const icon = await resolveAppIcon(absolute, {
                maxFileBytes,
                openDirectory,
                statFile,
                noteError,
                readFile: options.readFile,
              });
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
      } catch (error) {
        noteError(error);
      } finally {
        await handle.close().catch(() => undefined);
      }
    }
    level = next;
  }

  for (const htmlPath of ["index.html", "public/index.html"]) {
    found.push(
      ...(await readHtmlIcons({
        projectPath,
        htmlPath,
        maxFileBytes,
        imageExtensions,
        usable,
        noteError,
        ...(options.beforeOpen ? { beforeOpen: options.beforeOpen } : {}),
        ...(options.readFile ? { readFile: options.readFile } : {}),
      })),
    );
  }

  return { candidates: rankCandidates(dedupeAndroidDensities(dedupeByPath(found))), incomplete };
}

const STABLE_READ_ERRORS = new Set(["ENOENT", "ENOTDIR", "EACCES", "EPERM", "ELOOP"]);

/** A filesystem error that may go away: it has an `E...` code that is not a stable one. */
export function isTransientFilesystemError(error: unknown): boolean {
  const code = isRecord(error) ? error.code : undefined;
  return typeof code === "string" && /^E[A-Z0-9]+$/.test(code) && !STABLE_READ_ERRORS.has(code);
}

export function isStableReadError(error: unknown): boolean {
  const code = isRecord(error) ? error.code : undefined;
  return typeof code === "string" && STABLE_READ_ERRORS.has(code);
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
  if (/^favicon([-_].+)?$/.test(stem)) return "favicon";
  if (/^(logo|icon)([-_@.]?[a-z0-9]+)?$/.test(stem) && extension !== "ico") {
    if (input.relative.length === 1 || ASSET_DIRECTORIES.has(directoryName)) return "logo";
  }
  return undefined;
}

function dedupeByPath(candidates: WorkspaceIconCandidate[]): WorkspaceIconCandidate[] {
  const best = new Map<string, WorkspaceIconCandidate>();
  for (const candidate of candidates) {
    const current = best.get(candidate.path);
    if (!current || candidate.rank < current.rank) best.set(candidate.path, candidate);
  }
  return [...best.values()];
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
  const group = (candidate: WorkspaceIconCandidate) =>
    candidate.inline ? candidate.path.split("#")[0]! : candidate.path;
  return [...candidates].sort(
    (a, b) =>
      a.rank - b.rank ||
      a.path.split("/").length - b.path.split("/").length ||
      group(a).localeCompare(group(b)) ||
      (a.order ?? 0) - (b.order ?? 0) ||
      a.path.localeCompare(b.path),
  );
}

async function isUsableFile(
  absolutePath: string,
  maxFileBytes: number,
  statFile: (path: string) => Promise<Stats>,
  noteError: (error: unknown) => void,
): Promise<boolean> {
  try {
    const info = await statFile(absolutePath);
    return info.isFile() && info.size > 0 && info.size <= maxFileBytes;
  } catch (error) {
    noteError(error);
    return false;
  }
}

/** The largest image named by an AppIcon set's `Contents.json`, else its largest file. */
async function resolveAppIcon(
  setPath: string,
  io: {
    readonly maxFileBytes: number;
    readonly openDirectory: (path: string) => Promise<Dir>;
    readonly statFile: (path: string) => Promise<Stats>;
    readonly noteError: (error: unknown) => void;
    readonly readFile?: ((path: string) => Promise<Buffer>) | undefined;
  },
): Promise<string | undefined> {
  const { maxFileBytes, openDirectory, statFile, noteError, readFile: readContents } = io;
  let best: { readonly filename: string; readonly pixels: number } | undefined;
  try {
    const contentsPath = join(setPath, "Contents.json");
    if (!(await isUsableFile(contentsPath, maxFileBytes, statFile, noteError)))
      throw new Error("no Contents.json");
    let text: string;
    try {
      text = (await (readContents ?? readFile)(contentsPath)).toString("utf8");
    } catch (error) {
      noteError(error);
      throw error;
    }
    const contents = JSON.parse(text) as unknown;
    const images = isRecord(contents) && Array.isArray(contents.images) ? contents.images : [];
    for (const image of images) {
      if (!isRecord(image) || typeof image.filename !== "string") continue;
      const filename = basename(image.filename);
      if (!/\.(png|jpe?g)$/i.test(filename)) continue;
      const pixels = pixelsOf(image.size, image.scale);
      if (best && pixels <= best.pixels) continue;
      if (await isUsableFile(join(setPath, filename), maxFileBytes, statFile, noteError))
        best = { filename, pixels };
    }
  } catch {
    // Without a readable Contents.json the largest file by size is the best guess.
  }
  if (best) return best.filename;

  let largest: { readonly filename: string; readonly bytes: number } | undefined;
  try {
    const handle = await openDirectory(setPath);
    for await (const entry of handle) {
      if (!entry.isFile() || !/\.(png|jpe?g)$/i.test(entry.name)) continue;
      const info = await statFile(join(setPath, entry.name));
      if (info.isFile() && info.size <= maxFileBytes && (!largest || info.size > largest.bytes)) {
        largest = { filename: entry.name, bytes: info.size };
      }
    }
  } catch (error) {
    noteError(error);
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

interface HtmlIconLink {
  readonly kind: "declared" | "apple-touch";
  readonly href: string;
}

const RAW_TEXT_ELEMENTS = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "noscript",
]);

/** Reads icon `<link>` tags in one pass, skipping comments and the text of raw-text elements. */
function parseIconLinks(html: string): HtmlIconLink[] {
  const links: HtmlIconLink[] = [];
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf("<", index);
    if (open < 0) break;
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end < 0) break;
      index = end + 3;
      continue;
    }
    const named = /^<([A-Za-z][^\s/>]*)/.exec(html.slice(open, open + 64));
    if (!named) {
      const end = /^<[!?]/.test(html.slice(open, open + 2)) ? html.indexOf(">", open) : -1;
      index = end < 0 ? open + 1 : end + 1;
      continue;
    }
    const name = named[1]!.toLowerCase();
    const tag = readTag(html, open + 1 + named[1]!.length);
    index = tag.next;
    if (name === "link") {
      if (!tag.closed) continue;
      const href = tag.attributes.get("href")?.trim();
      const tokens = (tag.attributes.get("rel") ?? "").toLowerCase().split(/\s+/);
      if (!href) continue;
      if (tokens.some((t) => t === "apple-touch-icon" || t === "apple-touch-icon-precomposed")) {
        links.push({ kind: "apple-touch", href });
      } else if (tokens.includes("icon")) {
        links.push({ kind: "declared", href });
      }
    } else if (RAW_TEXT_ELEMENTS.has(name)) {
      const close = new RegExp(`</${name}[\\s/>]`, "gi");
      close.lastIndex = tag.next;
      const found = close.exec(html);
      if (!found) break;
      index = found.index;
    }
  }
  return links;
}

/** Reads attributes up to the tag's closing `>`, the way a browser does: quotes only open values. */
function readTag(
  html: string,
  from: number,
): { readonly attributes: Map<string, string>; readonly next: number; readonly closed: boolean } {
  const attributes = new Map<string, string>();
  let cursor = from;
  while (cursor < html.length) {
    while (/[\s/]/.test(html[cursor] ?? "x")) cursor += 1;
    if (html[cursor] === ">") return { attributes, next: cursor + 1, closed: true };
    const nameStart = cursor;
    while (cursor < html.length && !/[\s/>=]/.test(html[cursor]!)) cursor += 1;
    if (cursor === nameStart) cursor += 1;
    const name = html.slice(nameStart, cursor).toLowerCase();
    while (/\s/.test(html[cursor] ?? "x")) cursor += 1;
    let value = "";
    if (html[cursor] === "=") {
      cursor += 1;
      while (/\s/.test(html[cursor] ?? "x")) cursor += 1;
      const quote = html[cursor];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, cursor + 1);
        if (close < 0) return { attributes, next: html.length, closed: false };
        value = html.slice(cursor + 1, close);
        cursor = close + 1;
      } else {
        const valueStart = cursor;
        while (cursor < html.length && !/[\s>]/.test(html[cursor]!)) cursor += 1;
        value = html.slice(valueStart, cursor);
      }
    }
    if (name && !attributes.has(name)) attributes.set(name, value);
  }
  return { attributes, next: html.length, closed: false };
}

function decodeDataIcon(
  href: string,
  maxFileBytes: number,
): { readonly extension: "svg" | "png"; readonly bytes: Buffer } | undefined {
  const match = /^data:([^,]*),([\s\S]*)$/i.exec(href);
  if (!match) return undefined;
  const [mediaType = "", ...parameters] = match[1]!
    .split(";")
    .map((part) => part.trim().toLowerCase());
  const base64 = parameters.includes("base64");
  let bytes: Buffer;
  try {
    bytes = base64
      ? Buffer.from(match[2]!, "base64")
      : Buffer.from(decodeURIComponent(match[2]!), "utf8");
  } catch {
    return undefined;
  }
  if (bytes.length === 0 || bytes.length > maxFileBytes) return undefined;
  if (mediaType === "image/svg+xml") {
    if (bytes.length > SCAN_MAX_TEXT_BYTES) return undefined;
    return isWellFormedSvg(bytes) ? { extension: "svg", bytes } : undefined;
  }
  if (mediaType === "image/png" && base64 && isPngStructureValid(bytes))
    return { extension: "png", bytes };
  return undefined;
}

async function readHtmlIcons(input: {
  readonly projectPath: string;
  readonly htmlPath: string;
  readonly maxFileBytes: number;
  readonly imageExtensions: ReadonlySet<string>;
  readonly usable: (absolutePath: string) => Promise<boolean>;
  readonly noteError: (error: unknown) => void;
  readonly beforeOpen?: (path: string) => Promise<void>;
  readonly readFile?: (path: string) => Promise<Buffer>;
}): Promise<WorkspaceIconCandidate[]> {
  const { projectPath, htmlPath, maxFileBytes, imageExtensions, usable, noteError } = input;
  const htmlAbsolute = join(projectPath, htmlPath);
  let html: string;
  let projectReal: string;
  try {
    projectReal = await realpath(projectPath);
    const htmlReal = await realpath(htmlAbsolute);
    if (!htmlReal.startsWith(projectReal + sep)) return [];
    const bytes = await readPinnedFile(htmlAbsolute, {
      containedIn: projectPath,
      maxBytes: Math.min(maxFileBytes, SCAN_MAX_TEXT_BYTES),
      ...(input.beforeOpen ? { beforeOpen: input.beforeOpen } : {}),
      ...(input.readFile ? { readFile: input.readFile } : {}),
    });
    if (!bytes) return [];
    html = bytes.toString("utf8");
  } catch (error) {
    noteError(error);
    return [];
  }

  const candidates: WorkspaceIconCandidate[] = [];
  const inlineCount = { "apple-touch": 0, declared: 0 };
  for (const link of parseIconLinks(html)) {
    if (/^data:/i.test(link.href)) {
      inlineCount[link.kind] += 1;
      const position = inlineCount[link.kind];
      const inline = decodeDataIcon(link.href, maxFileBytes);
      if (!inline) continue;
      const name = link.kind === "apple-touch" ? "apple-touch-icon" : "icon";
      candidates.push({
        path: `${htmlPath}#${name}${position === 1 ? "" : `-${position}`}`,
        absolutePath: htmlAbsolute,
        rank: RANK[link.kind],
        kind: link.kind,
        inline,
        order: position,
      });
      continue;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(link.href) || link.href.startsWith("//")) continue;
    let linkPath: string;
    try {
      linkPath = decodeURIComponent(link.href.replace(/[?#].*$/s, ""));
    } catch {
      continue;
    }
    if (!linkPath) continue;
    const extension = linkPath.includes(".")
      ? linkPath.slice(linkPath.lastIndexOf(".") + 1).toLowerCase()
      : "";
    if (!imageExtensions.has(extension)) continue;
    const bases = linkPath.startsWith("/")
      ? [projectPath, join(projectPath, "public")]
      : [dirname(htmlAbsolute)];
    for (const base of bases) {
      const absolute = join(base, linkPath);
      let real: string;
      try {
        real = await realpath(absolute);
      } catch (error) {
        noteError(error);
        continue;
      }
      if (!real.startsWith(projectReal + sep) || !(await usable(real))) continue;
      const relative = relativePath(projectPath, absolute);
      if (relative.startsWith("..")) continue;
      candidates.push({
        path: relative.split(sep).join("/"),
        absolutePath: absolute,
        rank: RANK[link.kind],
        kind: link.kind,
      });
      break;
    }
  }
  return candidates;
}
