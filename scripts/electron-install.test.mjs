import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import zlib from "node:zlib";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const checkScript = path.join(root, "scripts/check-electron-install.mjs");
const electronDir = path.dirname(
  createRequire(path.join(root, "apps/desktop/package.json")).resolve("electron/package.json"),
);
const repairHint = (dir) =>
  `To repair: delete ${path.join(dir, "dist")}, then run "node install.js" in ${dir}.`;
const electronVersion = JSON.parse(
  readFileSync(path.join(electronDir, "package.json"), "utf8"),
).version;

function zipWithOneDeflatedEntry(name, data) {
  const nameBytes = Buffer.from(name);
  const compressed = zlib.deflateRawSync(data);
  const crc = zlib.crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(0x031e, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBytes.length, 12);
  end.writeUInt32LE(local.length + nameBytes.length + compressed.length, 16);
  return Buffer.concat([local, nameBytes, compressed, central, nameBytes, end]);
}

// Node 26.1 made pause() and resume() do nothing on a destroyed stream (nodejs/node#62557).
const extractUnderNode26StreamRules = `
const { Readable } = require("node:stream");
for (const name of ["pause", "resume"]) {
  const original = Readable.prototype[name];
  Readable.prototype[name] = function (...args) {
    return this.destroyed ? this : original.apply(this, args);
  };
}
require(process.argv[1])(process.argv[2], { dir: process.argv[3] }).then(() => process.stdout.write("extracted"));
`;

function brokenDist() {
  const dist = mkdtempSync(path.join(tmpdir(), "pi-gui-broken-electron-"));
  const relativeBinary = readFileSync(path.join(electronDir, "path.txt"), "utf8");
  mkdirSync(path.dirname(path.join(dist, relativeBinary)), { recursive: true });
  copyFileSync(
    path.join(electronDir, "dist", relativeBinary),
    path.join(dist, relativeBinary),
    constants.COPYFILE_FICLONE,
  );
  return { dist, binary: path.join(dist, relativeBinary) };
}

test("extract-zip writes every byte when destroyed streams ignore pause and resume", () => {
  const work = mkdtempSync(path.join(tmpdir(), "pi-gui-electron-unzip-"));
  const data = randomBytes(4 * 1024 * 1024);
  const zipPath = path.join(work, "fixture.zip");
  writeFileSync(zipPath, zipWithOneDeflatedEntry("Electron.app/Contents/Resources/big.bin", data));
  const extractZip = createRequire(path.join(electronDir, "package.json")).resolve("extract-zip");
  const out = path.join(work, "out");
  const result = spawnSync(
    process.execPath,
    ["-e", extractUnderNode26StreamRules, extractZip, zipPath, out],
    {
      encoding: "utf8",
      timeout: 60_000,
    },
  );
  assert.equal(result.stdout, "extracted", `extract-zip did not finish: ${result.stderr}`);
  assert.ok(readFileSync(path.join(out, "Electron.app/Contents/Resources/big.bin")).equals(data));
});

test("the install check passes on a complete Electron", () => {
  const result = spawnSync("pnpm", ["run", "--silent", "postinstall"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    new RegExp(`Electron ${electronVersion.replaceAll(".", "\\.")} is installed and starts`),
  );
});

const skipNote = "ELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download";

function electronPackageCopy(prefix) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  copyFileSync(path.join(electronDir, "package.json"), path.join(dir, "package.json"));
  copyFileSync(path.join(electronDir, "index.js"), path.join(dir, "index.js"));
  return dir;
}

function runCheck(dir, env = {}) {
  const base = { ...process.env };
  delete base.ELECTRON_SKIP_BINARY_DOWNLOAD;
  delete base.ELECTRON_OVERRIDE_DIST_PATH;
  return spawnSync(process.execPath, [checkScript, dir], {
    env: { ...base, ...env },
    encoding: "utf8",
  });
}

test("an incomplete Electron fails the install check and names the cause", () => {
  const noPathFile = electronPackageCopy("pi-gui-electron-no-path-");
  const missing = runCheck(noPathFile);
  assert.equal(missing.status, 1, missing.stdout + missing.stderr);
  assert.match(missing.stderr, /Electron check failed: .*path\.txt is missing/);
  assert.ok(missing.stderr.includes(repairHint(noPathFile)), missing.stderr);
  assert.ok(!missing.stderr.includes(skipNote), missing.stderr);

  const skipped = runCheck(noPathFile, { ELECTRON_SKIP_BINARY_DOWNLOAD: "1" });
  assert.equal(skipped.status, 1, skipped.stdout + skipped.stderr);
  assert.ok(skipped.stderr.includes(repairHint(noPathFile)), skipped.stderr);
  assert.ok(
    skipped.stderr.includes(`${skipNote} and the repair does nothing. Unset it first.`),
    skipped.stderr,
  );

  const noPackageRoot = mkdtempSync(path.join(tmpdir(), "pi-gui-electron-no-package-"));
  mkdirSync(path.join(noPackageRoot, "scripts"));
  copyFileSync(checkScript, path.join(noPackageRoot, "scripts/check-electron-install.mjs"));
  const noPackageEnv = { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: "1" };
  delete noPackageEnv.NODE_PATH;
  const noPackage = spawnSync(
    process.execPath,
    [path.join(noPackageRoot, "scripts/check-electron-install.mjs")],
    { env: noPackageEnv, encoding: "utf8" },
  );
  assert.equal(noPackage.status, 1, noPackage.stdout + noPackage.stderr);
  assert.ok(
    noPackage.stderr.includes("Electron check failed: the electron package is not installed"),
    noPackage.stderr,
  );
  assert.ok(
    noPackage.stderr.includes(`${skipNote} and the repair does nothing. Unset it first.`),
    noPackage.stderr,
  );

  const emptyPathFile = electronPackageCopy("pi-gui-electron-empty-path-");
  writeFileSync(path.join(emptyPathFile, "path.txt"), "");
  const empty = runCheck(emptyPathFile);
  assert.equal(empty.status, 1, empty.stdout + empty.stderr);
  assert.ok(
    empty.stderr.includes(
      `Electron check failed: ${path.join(emptyPathFile, "path.txt")} is empty`,
    ),
    empty.stderr,
  );
  assert.ok(empty.stderr.includes(repairHint(emptyPathFile)), empty.stderr);

  const otherVersion = electronPackageCopy("pi-gui-electron-other-version-");
  const manifest = JSON.parse(readFileSync(path.join(otherVersion, "package.json"), "utf8"));
  writeFileSync(
    path.join(otherVersion, "package.json"),
    JSON.stringify({ ...manifest, version: "0.0.0-mismatch" }),
  );
  copyFileSync(path.join(electronDir, "path.txt"), path.join(otherVersion, "path.txt"));
  const mismatch = runCheck(otherVersion, {
    ELECTRON_OVERRIDE_DIST_PATH: path.join(electronDir, "dist"),
  });
  assert.equal(mismatch.status, 1, mismatch.stdout + mismatch.stderr);
  assert.ok(
    mismatch.stderr.includes(
      `starts but reports Electron "${electronVersion}", while the electron package is 0.0.0-mismatch`,
    ),
    mismatch.stderr,
  );
  assert.ok(mismatch.stderr.includes(repairHint(otherVersion)), mismatch.stderr);

  const { dist, binary } = brokenDist();
  const cannotStart = spawnSync("pnpm", ["run", "--silent", "postinstall"], {
    cwd: root,
    env: { ...process.env, ELECTRON_OVERRIDE_DIST_PATH: dist },
    encoding: "utf8",
  });
  assert.notEqual(cannotStart.status, 0, cannotStart.stdout + cannotStart.stderr);
  assert.ok(
    cannotStart.stderr.includes(`Electron check failed: ${binary} could not start`),
    cannotStart.stderr,
  );
  assert.ok(cannotStart.stderr.includes(repairHint(electronDir)), cannotStart.stderr);
});

test("desktop tests stop before any test runs when Electron is incomplete", () => {
  const fixtureDir = mkdtempSync(path.join(tmpdir(), "pi-gui-electron-gate-"));
  const marker = path.join(fixtureDir, "test-ran");
  writeFileSync(
    path.join(fixtureDir, "playwright.config.ts"),
    `import config from ${JSON.stringify(path.join(root, "apps/desktop/playwright.config.ts"))};\nexport default { ...config, testDir: ${JSON.stringify(fixtureDir)} };\n`,
  );
  writeFileSync(
    path.join(fixtureDir, "gate.spec.ts"),
    [
      `import { writeFileSync } from "node:fs";`,
      `import { test } from ${JSON.stringify(require.resolve("@playwright/test"))};`,
      `import { TINY_PNG_BASE64 } from ${JSON.stringify(path.join(root, "apps/desktop/tests/helpers/electron-app.ts"))};`,
      `test("gate", () => { writeFileSync(${JSON.stringify(marker)}, TINY_PNG_BASE64); });`,
    ].join("\n"),
  );
  const { dist, binary } = brokenDist();
  const reportPath = path.join(fixtureDir, "report.json");
  const result = spawnSync(
    process.execPath,
    [
      require.resolve("@playwright/test/cli"),
      "test",
      "--config",
      path.join(fixtureDir, "playwright.config.ts"),
      "--reporter=json",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        ELECTRON_OVERRIDE_DIST_PATH: dist,
        PLAYWRIGHT_JSON_OUTPUT_NAME: reportPath,
      },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  const { expected, unexpected, flaky, skipped } = report.stats;
  assert.deepEqual(
    { expected, unexpected, flaky, skipped },
    { expected: 0, unexpected: 0, flaky: 0, skipped: 0 },
  );
  assert.ok(
    report.errors.some((error) => error.message.includes(`${binary} could not start`)),
    JSON.stringify(report.errors),
  );
  assert.equal(existsSync(marker), false);
});
