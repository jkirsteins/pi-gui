import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  swiftFormatDir,
  swiftlintDir,
  swiftlintPin,
  swiftlintVersion,
  toolsDir,
} from "./swift-tools.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const home = "/home/u";
const darwinSha = "c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0";
const linuxSha = "caeed6f4a679c35539ffaf124f6c4ab4a8416917f7d8796279dc52b74026059d";
const url = (asset) =>
  `https://github.com/realm/SwiftLint/releases/download/${swiftlintVersion}/${asset}`;

test("the SwiftLint pin and the tools folder follow the platform", () => {
  for (const arch of ["arm64", "x64"]) {
    assert.deepEqual(swiftlintPin("darwin", arch), {
      asset: "portable_swiftlint.zip",
      sha256: darwinSha,
      url: url("portable_swiftlint.zip"),
    });
  }
  assert.equal(toolsDir("darwin", {}, home), "/home/u/Library/Caches/pi-gui/tools");
  assert.deepEqual(swiftlintPin("linux", "x64"), {
    asset: "swiftlint_linux_amd64.zip",
    sha256: linuxSha,
    url: url("swiftlint_linux_amd64.zip"),
  });
  assert.equal(toolsDir("linux", { XDG_CACHE_HOME: "/xdg" }, home), "/xdg/pi-gui/tools");
  assert.equal(toolsDir("linux", {}, home), "/home/u/.cache/pi-gui/tools");
  assert.equal(
    toolsDir("linux", { XDG_CACHE_HOME: "relative" }, home),
    "/home/u/.cache/pi-gui/tools",
  );
  assert.throws(() => swiftlintPin("linux", "arm64"), /SwiftLint is not pinned for linux-arm64/);
  assert.throws(() => swiftlintPin("win32", "x64"), /SwiftLint is not pinned for win32-x64/);
  for (const platform of ["darwin", "linux"]) {
    assert.equal(toolsDir(platform, { PI_GUI_TOOLS_DIR: "/tools" }, home), "/tools");
  }
});

test("a SwiftLint run that skips a rule fails the iOS lint", () => {
  const tools = fs.mkdtempSync(path.join(tmpdir(), "swift-tools-test-"));
  const write = (dir, name, body) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  };
  write(
    swiftFormatDir(tools),
    "swift-format",
    'if [ "$1" = "--version" ]; then echo 604.0.0; fi\nexit 0',
  );
  const fakeSwiftlint = (lintBody) =>
    write(
      swiftlintDir(tools),
      "swiftlint",
      `if [ "$1" = "version" ]; then echo ${swiftlintVersion}; exit 0; fi\n${lintBody}\nexit 0`,
    );
  const lint = () =>
    spawnSync(process.execPath, ["apps/ios/scripts/ios.mjs", "lint"], {
      cwd: repoRoot,
      env: { ...process.env, PI_GUI_TOOLS_DIR: tools },
      encoding: "utf8",
    });
  fakeSwiftlint(
    `echo "warning: Skipping enabled rule 'statement_position' because it requires SourceKit and SourceKit access is prohibited." >&2`,
  );
  const skipped = lint();
  assert.notEqual(skipped.status, 0);
  assert.match(skipped.stdout + skipped.stderr, /statement_position/);
  fakeSwiftlint(":");
  const clean = lint();
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
});
