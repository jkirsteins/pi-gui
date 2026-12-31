// Installs the pinned SwiftLint and swift-format into a cache outside the worktree. Never uses PATH.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const swiftlintVersion = "0.65.1";
export const swiftFormatVersion = "604.0.0";
const swiftlintPins = {
  darwin: {
    asset: "portable_swiftlint.zip",
    sha256: "c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0",
  },
  "linux-x64": {
    asset: "swiftlint_linux_amd64.zip",
    sha256: "caeed6f4a679c35539ffaf124f6c4ab4a8416917f7d8796279dc52b74026059d",
  },
};
const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "tools",
  "pi-ios-tools",
);

export function swiftlintPin(platform = process.platform, arch = process.arch) {
  const pin = swiftlintPins[platform === "darwin" ? "darwin" : `${platform}-${arch}`];
  if (!pin) throw new Error(`SwiftLint is not pinned for ${platform}-${arch}`);
  return {
    ...pin,
    url: `https://github.com/realm/SwiftLint/releases/download/${swiftlintVersion}/${pin.asset}`,
  };
}

export function toolsDir(platform = process.platform, env = process.env, home = homedir()) {
  if (env.PI_GUI_TOOLS_DIR) return env.PI_GUI_TOOLS_DIR;
  if (platform === "darwin") return path.join(home, "Library", "Caches", "pi-gui", "tools");
  const cache =
    env.XDG_CACHE_HOME && path.isAbsolute(env.XDG_CACHE_HOME)
      ? env.XDG_CACHE_HOME
      : path.join(home, ".cache");
  return path.join(cache, "pi-gui", "tools");
}

export function swiftlintDir(tools) {
  return path.join(tools, `swiftlint-${swiftlintVersion}-${swiftlintPin().sha256.slice(0, 12)}`);
}

export function swiftFormatDir(tools) {
  return path.join(tools, `swift-format-${swiftFormatVersion}-${swiftFormatKey()}`);
}

function swiftFormatSources() {
  return {
    manifest: fs.readFileSync(path.join(packageDir, "Package.swift")),
    resolved: fs.readFileSync(path.join(packageDir, "Package.resolved")),
  };
}

function swiftFormatKey() {
  const { manifest, resolved } = swiftFormatSources();
  return crypto
    .createHash("sha256")
    .update(manifest)
    .update(Buffer.from([0]))
    .update(resolved)
    .digest("hex")
    .slice(0, 12);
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
  const pin = swiftlintPin();
  const dir = swiftlintDir(tools);
  const binary = path.join(dir, "swiftlint");
  const isGood = () => versionOf(binary, ["version"]) === swiftlintVersion;
  if (isGood()) return binary;
  const temp = fs.mkdtempSync(path.join(tools, "tmp-swiftlint-"));
  try {
    const response = await fetch(pin.url);
    if (!response.ok) throw new Error(`Downloading ${pin.url} failed: HTTP ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    const actual = sha256(zip);
    if (actual !== pin.sha256) {
      throw new Error(`SwiftLint zip has SHA-256 ${actual}, expected ${pin.sha256}`);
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
  const { manifest, resolved } = swiftFormatSources();
  const dir = swiftFormatDir(tools);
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
