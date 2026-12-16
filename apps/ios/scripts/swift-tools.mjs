// Installs the pinned SwiftLint and swift-format into a cache outside the worktree. Never uses PATH.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const swiftlintVersion = "0.65.1";
export const swiftlintSha256 = "c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0";
export const swiftFormatVersion = "604.0.0";
const swiftlintUrl = `https://github.com/realm/SwiftLint/releases/download/${swiftlintVersion}/portable_swiftlint.zip`;
const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "tools",
  "pi-ios-tools",
);

export function toolsDir() {
  return (
    process.env.PI_GUI_TOOLS_DIR || path.join(homedir(), "Library", "Caches", "pi-gui", "tools")
  );
}

function versionOf(binary, args) {
  const result = spawnSync(binary, args, { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

// Moves `from` to `to`. When another process got there first, uses its result if it passes `isGood`.
function publish(from, to, isGood) {
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if (!isGood()) throw error;
  }
}

async function ensureSwiftlint(tools) {
  const dir = path.join(tools, `swiftlint-${swiftlintVersion}-${swiftlintSha256.slice(0, 12)}`);
  const binary = path.join(dir, "swiftlint");
  const isGood = () => versionOf(binary, ["version"]) === swiftlintVersion;
  if (isGood()) return binary;
  const temp = fs.mkdtempSync(path.join(tools, "tmp-swiftlint-"));
  try {
    const response = await fetch(swiftlintUrl);
    if (!response.ok)
      throw new Error(`Downloading ${swiftlintUrl} failed: HTTP ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    const actual = sha256(zip);
    if (actual !== swiftlintSha256) {
      throw new Error(`SwiftLint zip has SHA-256 ${actual}, expected ${swiftlintSha256}`);
    }
    fs.writeFileSync(path.join(temp, "swiftlint.zip"), zip);
    const unzip = spawnSync(
      "/usr/bin/unzip",
      ["-q", path.join(temp, "swiftlint.zip"), "-d", path.join(temp, "out")],
      {
        encoding: "utf8",
      },
    );
    if (unzip.status !== 0) throw new Error(`unzip failed: ${unzip.stderr}`);
    if (versionOf(path.join(temp, "out", "swiftlint"), ["version"]) !== swiftlintVersion) {
      throw new Error(`The downloaded swiftlint does not print ${swiftlintVersion}`);
    }
    publish(path.join(temp, "out"), dir, isGood);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return binary;
}

export function ensureSwiftFormat(tools) {
  const manifest = fs.readFileSync(path.join(packageDir, "Package.swift"));
  const resolved = fs.readFileSync(path.join(packageDir, "Package.resolved"));
  const key = crypto
    .createHash("sha256")
    .update(manifest)
    .update(Buffer.from([0]))
    .update(resolved)
    .digest("hex")
    .slice(0, 12);
  const dir = path.join(tools, `swift-format-${swiftFormatVersion}-${key}`);
  const binary = path.join(dir, "swift-format");
  const isGood = () => versionOf(binary, ["--version"]) === swiftFormatVersion;
  if (isGood()) return binary;
  process.stderr.write(
    `Building the pinned swift-format ${swiftFormatVersion} once. This takes about 4 minutes.\n`,
  );
  fs.mkdirSync(tools, { recursive: true });
  const work = fs.mkdtempSync(path.join(tools, "tmp-swift-format-"));
  try {
    const source = path.join(work, "pi-ios-tools");
    fs.mkdirSync(source);
    fs.writeFileSync(path.join(source, "Package.swift"), manifest);
    fs.writeFileSync(path.join(source, "Package.resolved"), resolved);
    const scratch = path.join(work, "build");
    const build = spawnSync(
      "swift",
      [
        "build",
        "-c",
        "release",
        "--product",
        "swift-format",
        "--package-path",
        source,
        "--scratch-path",
        scratch,
        "--force-resolved-versions",
      ],
      { stdio: ["ignore", process.stderr, process.stderr] },
    );
    if (build.status !== 0) throw new Error("Building swift-format failed.");
    const out = path.join(work, "out");
    fs.mkdirSync(out);
    fs.copyFileSync(path.join(scratch, "release", "swift-format"), path.join(out, "swift-format"));
    if (versionOf(path.join(out, "swift-format"), ["--version"]) !== swiftFormatVersion) {
      throw new Error(`The built swift-format does not print ${swiftFormatVersion}`);
    }
    publish(out, dir, isGood);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return binary;
}

export async function ensureSwiftTools() {
  const tools = toolsDir();
  fs.mkdirSync(tools, { recursive: true });
  return { swiftlint: await ensureSwiftlint(tools), swiftFormat: ensureSwiftFormat(tools) };
}
