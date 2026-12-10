# Design

## Context

Electron 37.10.3 installs its binary in a `postinstall` step (`node_modules/electron/install.js`). The step downloads the zip through `@electron/get`, unzips it into `dist/` with `extract-zip` 2.0.1, and then writes `path.txt`. `extract-zip` 2.0.1 uses `yauzl` 2.10.0, and `yauzl` 2.10.0 reads the zip through `fd-slicer` 1.1.0.

This machine runs Homebrew Node 26.4.0. CI runs Node 22. pnpm is 10.25.0 with `node-linker=hoisted`.

## Root cause (measured)

1. **Node change.** Node 26.1.0 added an early return to `Readable.prototype.resume()` and `pause()` when the stream is destroyed (nodejs/node#62557). It is the only behaviour change in `lib/internal/streams/readable.js` between v26.0.0 and v26.1.0. Node 24.16.0 had the same change and 24.18.0 reverted it (nodejs/node#63834, issue #63487). Node 26 keeps it.
2. **fd-slicer.** At the end of a byte range, `fd-slicer` 1.1.0 runs `this.destroyed = true; this.push(null)`. When zlib applies backpressure, one chunk is still buffered and the pipe is paused. When zlib drains, `pipe` calls `resume()`, which now does nothing. The last chunk never flows. Nothing is left on the event loop, so Node exits with code 0 while the unzip promise is still pending.
3. **pnpm cache.** pnpm stores the result of a build step in its side-effects cache, keyed by platform, Node major and a hash of the dependency graph. This machine's store holds the key `darwin;arm64;node26;deps=pyBdhE+u4N...` for electron 37.10.3 with only 4 files in `dist/`. Every install on Node 26 imports those files, marks electron as built and skips `install.js`.

## Spikes

All runs used scratch folders under `/tmp`. The real pnpm store and `~/Library/Caches/electron` were only read.

| Spike                                                                          | Result                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extract-zip` 2.0.1 on the cached darwin zip, 20 runs each                     | Node 26.4.0: 0 of 20 complete, every run exits 0 with the promise pending and 4 files written. Node 22.24.0: 20 of 20 complete (110 files).                                                                                                                                                                                                                                                               |
| Same, 6 runs in parallel, 12 runs total                                        | Node 26.4.0: 0 of 12.                                                                                                                                                                                                                                                                                                                                                                                     |
| Node versions                                                                  | 22.24.0, 24.24.0, 25.9.0, 26.0.0 complete. 26.1.0, 26.2.0, 26.3.0, 26.4.0, 26.15.0 stall.                                                                                                                                                                                                                                                                                                                 |
| Layers                                                                         | The `fd-slicer` stream alone delivers every byte. `fd-slicer` -> `zlib.createInflateRaw()` stalls after 3 chunks of 64 KiB. `fs.createReadStream` -> inflate on the same range completes.                                                                                                                                                                                                                 |
| Minimal repro without zip or zlib (`/tmp/task-310-spike/scripts/min-repro.js`) | Exits 1 on Node 26.1 and later, exits 0 on 22, 24.24, 25 and 26.0.                                                                                                                                                                                                                                                                                                                                        |
| Override `extract-zip>yauzl: 3.4.0` on the cached zip                          | Node 26.4.0: 20 of 20, plus 12 of 12 in parallel. Node 26.15.0: 5 of 5. Node 22.24.0: 5 of 5.                                                                                                                                                                                                                                                                                                             |
| Repo clone, empty store, Node 26.4.0, no override                              | `pnpm install` exits 0. `dist/` has 23 entries and no `path.txt`. The store gets the key `node26;deps=pyBdhE+u4N...`, the same key as this machine's real store.                                                                                                                                                                                                                                          |
| Repo clone, same store as the previous row, Node 26.4.0, with override         | The override changes the key to `deps=YCb8...`. `install.js` runs and `dist/` has 256 entries. Electron starts. So the override also bypasses the real store's bad entry.                                                                                                                                                                                                                                 |
| Root `postinstall` check, clone without override                               | `pnpm install` exits 1 with `Electron check failed: .../node_modules/electron/path.txt is missing ...`.                                                                                                                                                                                                                                                                                                   |
| Root `postinstall` on an up-to-date install                                    | pnpm runs the root `postinstall` on every `pnpm install`, also when nothing changed. With `path.txt` removed, it exits 1.                                                                                                                                                                                                                                                                                 |
| Repair hint                                                                    | `rm -rf node_modules/electron/dist` and then `node install.js` in `node_modules/electron` restored a complete Electron under Node 26 with the override.                                                                                                                                                                                                                                                   |
| Binary probe                                                                   | `ELECTRON_RUN_AS_NODE=1 <binary> -e "process.stdout.write(process.versions.electron)"` prints `37.10.3` in about 100 ms. On a `dist/` with `path.txt` but no `Frameworks/`, dyld fails with `Library not loaded: @rpath/Electron Framework.framework/...`.                                                                                                                                                |
| `scripts/electron-install.test.mjs` (code below) in the clone                  | macOS: 4 of 4 pass on Node 26.4.0 and on Node 22.24.0 (pnpm also on Node 22). Linux: see "Linux (measured)".                                                                                                                                                                                                                                                                                              |
| Mutants                                                                        | Putting yauzl 2.10.0 back under `extract-zip` fails the unzip test on Node 26 and on Node 22. Removing the root `postinstall` fails the two install-check tests. Removing the binary probe fails the incomplete-Electron test and the desktop-test-gate test. Removing the hook in `electron-app.ts` fails the desktop-test-gate test. Changing the `To repair:` line fails the incomplete-Electron test. |

## Decisions

- **Fix the unzip with a pnpm override, not a Node pin.** `extract-zip>yauzl: 3.4.0` is the narrowest override that works. yauzl 3.3.1 fixed the destroyed-stream bug, and 3.4.0 is the latest version. `extract-zip` 2.0.1 calls only `yauzl.open`, `readEntry`, `openReadStream` and `close`, which yauzl 3 keeps. A Node pin would force the user off Node 26 and leave the bug in place for anyone on Node 26.
- **Test Node 26 behaviour on any Node.** CI runs Node 22, where the old yauzl works. So the unzip test patches `Readable.prototype.pause` and `resume` the same way Node 26.1 does, in a child process, and then runs the installed `extract-zip`. The zip is generated in the test (one 4 MiB entry of random bytes, deflated), so the test needs no download. 4 MiB is far above the size that triggers backpressure (the real stall happened at 204727 bytes).
- **Detect with path.txt and a real start of the binary.** A file list would need a list per platform. Starting the binary with `ELECTRON_RUN_AS_NODE=1` needs no display and works the same on macOS, Linux and Windows. The check reads the binary path through the electron package's own `index.js`, so `ELECTRON_OVERRIDE_DIST_PATH` works for tests.
- **The check finds electron from `apps/desktop/package.json`,** because that package declares it. An optional first argument names another electron package folder, which the tests use for the missing-`path.txt` case.
- **Broken-binary fixture.** The tests copy only the Electron binary into an empty temp folder, at the same relative path as in `path.txt`, and point `ELECTRON_OVERRIDE_DIST_PATH` at it. On macOS the 50 KB launcher then cannot load `Electron Framework`. On Linux the binary exits with code 127 and `error while loading shared libraries: libffmpeg.so` (measured, see below). The copy uses `COPYFILE_FICLONE`, so it is instant on APFS and a plain copy elsewhere.
- **Hook point for tests.** Every desktop spec reaches Electron through `apps/desktop/tests/helpers/electron-app.ts`, which already calls `require("electron")` when it loads. The check runs right before that line, once per Playwright worker. A Playwright `globalSetup` would also run for unit tests that never touch Electron.
- **The failure message names both possible causes.** A binary that cannot start means either Electron's files are incomplete or a system library it needs is missing. The Linux run on a bare image showed the second case (`libnspr4.so`). So the message reads `<binary> could not start (<exit code and first error line>). Its files are incomplete, or a system library it needs is missing.` The error line from the loader names the exact missing file.
- **`ELECTRON_SKIP_BINARY_DOWNLOAD` still fails the check.** No workflow or script in the repository sets it. If someone sets it, the check fails, which is correct because there is no Electron to test with. Since review fix round 1, the message also says to unset the variable before the repair, because `install.js` does nothing while it is set.

## CI and platforms

The test file is added to `test:guards`, which runs in the `check` CI job on `ubuntu-latest` with Node 22.

### Linux (measured)

Setup: Docker container `node:22-bookworm` on linux arm64 (OrbStack), Node 22.24.0, pnpm 10.25.0, the spike repo copied into the container, and the pnpm store inside the container. No `DISPLAY` and no xvfb.

| Run                                                                                                                                                     | Result                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` on the bare image                                                                                                      | Electron's unzip completes (`path.txt` and all of `dist/`). The root `postinstall` fails with exit 1: `.../dist/electron could not start (exit code 127, signal null: ... error while loading shared libraries: libnspr4.so: cannot open shared object file: No such file or directory)`. The image lacks Electron's system libraries. |
| Same, after `apt-get install` of Electron's runtime libraries (`libnss3`, `libnspr4`, `libgtk-3-0`, `libgbm1`, `libasound2` and their usual companions) | `pnpm install` exits 0 and prints `Electron 37.10.3 is installed and starts: /work/node_modules/electron/dist/electron`.                                                                                                                                                                                                               |
| `node --test scripts/electron-install.test.mjs`, no display                                                                                             | 4 of 4 pass.                                                                                                                                                                                                                                                                                                                           |
| Broken-binary fixture (only `dist/electron` copied, 192 MB)                                                                                             | `pnpm run --silent postinstall` exits 1: `Electron check failed: /tmp/broken-.../electron could not start (exit code 127, signal null: /tmp/broken-.../electron: error while loading shared libraries: libffmpeg.so: cannot open shared object file: No such file or directory).` It is followed by the `To repair:` line.             |
| Scenario 4 by hand, same fixture, no display                                                                                                            | Playwright exits 1. The error is thrown at `apps/desktop/tests/helpers/electron-app.ts:42` with the same `Electron check failed:` message, then `Error: No tests found`. The spec's marker file is never written. No xvfb is needed, because the check runs when the helper loads, before any test.                                    |
| Unzip mutant (yauzl 2.10.0 under `extract-zip`)                                                                                                         | Scenario 1's test fails with `extract-zip did not finish`. It passes again after the mutant is removed.                                                                                                                                                                                                                                |
| `libnspr4` removed again                                                                                                                                | `node scripts/check-electron-install.mjs` exits 1 and names `libnspr4.so`.                                                                                                                                                                                                                                                             |

`ubuntu-latest` has Electron's system libraries: the desktop core shards there start Electron and install only `xvfb`, `openbox` and `libnotify4`. So the `check` job runs like the second row.

### Windows (CI only)

The root `postinstall` also runs in the `windows-latest` job. The test file does not run on Windows, because `test:guards` runs only in the Linux `check` job. This machine cannot run Windows: OrbStack and Docker on macOS run only Linux containers, and there is no Windows VM. The Windows job on the first push confirms that `electron.exe` starts with `ELECTRON_RUN_AS_NODE=1`.

## Risks

- Windows is not measured. If the binary probe fails on `windows-latest`, the Windows job shows it on the first push.
- On a Linux machine without Electron's system libraries, `pnpm install` now fails, as measured on the bare image. Electron cannot start there either, so desktop tests could not run anyway. The message names the missing library.
- Each Playwright worker now takes about 100 to 400 ms longer to load the helper.
- Branches without this change still get the broken Electron from this machine's store on Node 26. Removing that store entry is out of scope.

## Reference code (tested in the spike)

Review fix round 1 changes `scripts/check-electron-install.mjs` and `scripts/electron-install.test.mjs`. Apply the diffs in "Review fix round 1 / Code changes" on top of the code below.

`scripts/check-electron-install.mjs`:

```js
#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function fail(message, electronDir) {
  const repair = electronDir
    ? `\nTo repair: delete ${path.join(electronDir, "dist")}, then run "node install.js" in ${electronDir}.`
    : "";
  console.error(`Electron check failed: ${message}${repair}`);
  process.exit(1);
}

let electronDir = process.argv[2] && path.resolve(process.argv[2]);
if (!electronDir) {
  try {
    const desktopRequire = createRequire(path.join(root, "apps/desktop/package.json"));
    electronDir = path.dirname(desktopRequire.resolve("electron/package.json"));
  } catch (error) {
    fail(`the electron package is not installed (${error.message.split("\n")[0]}).`);
  }
}

const pathFile = path.join(electronDir, "path.txt");
if (!existsSync(pathFile)) {
  fail(`${pathFile} is missing, so Electron's download or unzip did not finish.`, electronDir);
}

const { version } = JSON.parse(readFileSync(path.join(electronDir, "package.json"), "utf8"));
const binary = createRequire(path.join(electronDir, "package.json"))(electronDir);
const probe = spawnSync(binary, ["-e", "process.stdout.write(process.versions.electron)"], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  encoding: "utf8",
  timeout: 60_000,
});
if (probe.status !== 0 || probe.stdout !== version) {
  const reason = probe.error
    ? probe.error.message
    : `exit code ${probe.status}, signal ${probe.signal}: ${(probe.stderr || "").trim().split("\n")[0]}`;
  fail(
    `${binary} could not start (${reason}). Its files are incomplete, or a system library it needs is missing.`,
    electronDir,
  );
}
console.log(`Electron ${version} is installed and starts: ${binary}`);
```

`scripts/electron-install.test.mjs`:

```js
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

test("an incomplete Electron fails the install check and names the cause", () => {
  const noPathFile = mkdtempSync(path.join(tmpdir(), "pi-gui-electron-no-path-"));
  copyFileSync(path.join(electronDir, "package.json"), path.join(noPathFile, "package.json"));
  copyFileSync(path.join(electronDir, "index.js"), path.join(noPathFile, "index.js"));
  const missing = spawnSync(process.execPath, [checkScript, noPathFile], { encoding: "utf8" });
  assert.equal(missing.status, 1, missing.stdout + missing.stderr);
  assert.match(missing.stderr, /Electron check failed: .*path\.txt is missing/);
  assert.ok(missing.stderr.includes(repairHint(noPathFile)), missing.stderr);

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
  const result = spawnSync(
    process.execPath,
    [
      require.resolve("@playwright/test/cli"),
      "test",
      "--config",
      path.join(fixtureDir, "playwright.config.ts"),
    ],
    {
      cwd: root,
      env: { ...process.env, ELECTRON_OVERRIDE_DIST_PATH: dist },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  assert.notEqual(result.status, 0, result.stdout + result.stderr);
  assert.ok(
    (result.stdout + result.stderr).includes(`${binary} could not start`),
    result.stdout + result.stderr,
  );
  assert.equal(existsSync(marker), false);
});
```

Hook in `apps/desktop/tests/helpers/electron-app.ts`:

```diff
@@ -1,4 +1,4 @@
-import { execFile, spawn, type ChildProcess } from "node:child_process";
+import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
 import { copyFile, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
 import { createRequire } from "node:module";
 import { delimiter, dirname, join, resolve } from "node:path";
@@ -33,6 +33,14 @@ export * from "./native-input";
 const desktopDir = resolve(__dirname, "..", "..");
 const execFileAsync = promisify(execFile);
 const require = createRequire(__filename);
+const electronCheck = spawnSync(
+  process.execPath,
+  [resolve(desktopDir, "..", "..", "scripts", "check-electron-install.mjs")],
+  { encoding: "utf8" },
+);
+if (electronCheck.status !== 0) {
+  throw new Error(electronCheck.stderr.trim() || "Electron check failed");
+}
 const electronExecutablePath = require("electron") as string;
 const REAL_AUTH_ENV_VAR = "PI_APP_REAL_AUTH";
 // Quit is bounded at a few seconds in main; past this the app is stuck, not slow.
```

## Review fix round 1

Review of PR #80 at `ac19c995`. All four BLOCKING findings were reproduced and are accepted. The exact code changes are at the end of this section. The checkbox tasks are in `tasks.md`, section "Review fix round 1".

### Findings

| #   | Finding                                                                                       | Decision | Evidence                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | An empty `path.txt` passes the existence check, then Electron's `index.js` throws a raw stack | Accepted | `node scripts/check-electron-install.mjs /tmp/pi-pr80-review.gOGNYp/empty-path` (0-byte `path.txt`): exit 1, raw `Error: Electron failed to install correctly` stack from `index.js:17`, no `Electron check failed:` and no `To repair:`. `index.js` treats an empty `path.txt` as missing and throws.                                                                                            |
| 2   | A version mismatch is reported as a launch failure with an empty cause                        | Accepted | `.../wrong-version` (package 37.10.2, real 37.10.3 binary): exit 1, `could not start (exit code 0, signal null: )`. The binary started and printed `37.10.3`. The message names the wrong cause.                                                                                                                                                                                                  |
| 3   | With `ELECTRON_SKIP_BINARY_DOWNLOAD` set, the repair line does nothing                        | Accepted | `ELECTRON_SKIP_BINARY_DOWNLOAD=1 node scripts/check-electron-install.mjs .../no-path`: exit 1 with only the usual repair line. `install.js` lines 13 to 15 exit 0 without doing anything when the variable is set, so the repair cannot work. This supersedes the earlier decision "No guard for `ELECTRON_SKIP_BINARY_DOWNLOAD`": the check still fails, but the message now names the variable. |
| 4   | The Playwright test proves only that the test body did not run, not that no test started      | Accepted | In `/tmp/task-310-r1/late-gate`, I moved the helper's throw into `test.beforeAll`. The test "desktop tests stop before any test runs when Electron is incomplete" still passed. The reviewer's JSON reports show 1 failed test result for that mutant and 0 for the PR head, where Playwright reports the error as a load error and then `No tests found`.                                        |

### Decisions

- **Empty `path.txt`:** the check reads `path.txt` and fails with `<path.txt> is empty, so Electron's install step did not finish.` when its trimmed content is empty. This runs before `index.js` is loaded, so `index.js` can no longer throw for this case.
- **Version mismatch:** the probe has two failure branches. A spawn error or a non-zero exit keeps the `could not start` message. A clean start that prints another version fails with `<binary> starts but reports Electron "<printed>", while the electron package is <version>. The unpacked files belong to another Electron version.`
- **Skipped download:** `fail()` adds the line `ELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download and the repair does nothing. Unset it first.` whenever it prints a repair line and the variable is non-empty. It uses the same truthiness test as `install.js`. The failure and the repair line stay as approved.
- **Test isolation:** the scenario 3 test runs the check through a `runCheck(dir, env)` helper. The helper removes `ELECTRON_SKIP_BINARY_DOWNLOAD` and `ELECTRON_OVERRIDE_DIST_PATH` from the inherited environment, so a variable set on the developer's machine or in CI cannot change the result.
- **Version fixture without symlinks:** the mismatch case copies `package.json` (version changed to `0.0.0-mismatch`), `index.js` and `path.txt`, and points `ELECTRON_OVERRIDE_DIST_PATH` at the installed `dist`. That starts the real binary with no symlink, so it works on every OS.
- **Zero test results:** the scenario 4 test runs Playwright with `--reporter=json` and `PLAYWRIGHT_JSON_OUTPUT_NAME=<fixture>/report.json`. It asserts that `stats.expected`, `unexpected`, `flaky` and `skipped` are all 0. It also asserts that one of the report's top-level `errors` contains `<binary> could not start`, and that the body marker does not exist. This replaces the stdout check, because the JSON reporter writes the error into the report.

### Contract change (applied to the spec)

The Verified-by commands and test names stay the same. `specs/electron-install/spec.md` now holds these wording changes:

- **Requirement "The install checks that Electron starts":**
  - "`path.txt` exists" becomes "`path.txt` is non-empty".
  - New last sentence: "If `ELECTRON_SKIP_BINARY_DOWNLOAD` is set, the message SHALL also say to unset it first, since the download is skipped."
  - The rest is shortened with the same meaning, because `openspec validate --strict` rejects requirement text over 500 characters.
- **Scenario "An incomplete Electron fails the check and names the cause":** the two existing WHEN/THEN pairs stay. Three pairs are added:
  - **WHEN** the check runs on a copy of the electron package whose `path.txt` is empty **THEN** it exits 1, its error output contains `Electron check failed: <path.txt path> is empty`, and it contains the repair line for that copy's folder.
  - **WHEN** the check runs on a copy of the electron package whose `package.json` version is `0.0.0-mismatch`, with `ELECTRON_OVERRIDE_DIST_PATH` set to the installed Electron's `dist` **THEN** it exits 1, its error output contains `starts but reports Electron "<installed version>", while the electron package is 0.0.0-mismatch`, and it contains the repair line for that copy's folder.
  - **WHEN** the check runs on the copy that has no `path.txt`, with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` **THEN** it exits 1, and its error output contains the repair line and `ELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download and the repair does nothing. Unset it first.`. Without the variable, that line is absent.
- **Scenario "A Playwright run stops before its first test":** the THEN becomes: "Playwright exits non-zero. Its JSON report counts no test results (0 expected, 0 unexpected, 0 flaky, 0 skipped). One of the report's errors contains `<binary path> could not start`. The spec's test body never runs."

### Spike results

All runs used `/tmp/task-310-r1/fix`, a copy of the PR head with the changes below, and the repository's Prettier config.

| Run                                                                                                              | Result                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `node --test scripts/electron-install.test.mjs`, macOS Node 26.4.0                                               | 4 of 4 pass                                                                                                                  |
| Same, macOS Node 22.24.0                                                                                         | 4 of 4 pass                                                                                                                  |
| Same, Linux container `node:22-bookworm` arm64, pnpm 10.25.0, Electron's runtime libraries installed, no display | `pnpm install --frozen-lockfile` exits 0. 4 of 4 pass.                                                                       |
| Mutant: check moved to `test.beforeAll`                                                                          | "desktop tests stop before any test runs when Electron is incomplete" fails                                                  |
| Mutant: empty-`path.txt` check removed                                                                           | "an incomplete Electron fails the install check and names the cause" fails                                                   |
| Mutant: old combined condition `probe.status !== 0 \|\| probe.stdout !== version`                                | same test fails                                                                                                              |
| Mutant: skip note removed                                                                                        | same test fails                                                                                                              |
| The reviewer's three fixtures with the fixed script                                                              | Each exits 1 with `Electron check failed:`, the named cause and the repair line. The skip fixture also prints the skip line. |
| ESLint and Prettier (repository config) on both files                                                            | clean                                                                                                                        |

### Code changes

`scripts/check-electron-install.mjs`:

```diff
@@ -8,9 +8,13 @@
 const root = fileURLToPath(new URL("../", import.meta.url));

 function fail(message, electronDir) {
-  const repair = electronDir
+  let repair = electronDir
     ? `\nTo repair: delete ${path.join(electronDir, "dist")}, then run "node install.js" in ${electronDir}.`
     : "";
+  if (electronDir && process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {
+    repair +=
+      "\nELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download and the repair does nothing. Unset it first.";
+  }
   console.error(`Electron check failed: ${message}${repair}`);
   process.exit(1);
 }
@@ -30,6 +34,10 @@
   fail(`${pathFile} is missing, so Electron's download or unzip did not finish.`, electronDir);
 }

+if (readFileSync(pathFile, "utf8").trim() === "") {
+  fail(`${pathFile} is empty, so Electron's install step did not finish.`, electronDir);
+}
+
 const { version } = JSON.parse(readFileSync(path.join(electronDir, "package.json"), "utf8"));
 const binary = createRequire(path.join(electronDir, "package.json"))(electronDir);
 const probe = spawnSync(binary, ["-e", "process.stdout.write(process.versions.electron)"], {
@@ -37,7 +45,7 @@
   encoding: "utf8",
   timeout: 60_000,
 });
-if (probe.status !== 0 || probe.stdout !== version) {
+if (probe.error || probe.status !== 0) {
   const reason = probe.error
     ? probe.error.message
     : `exit code ${probe.status}, signal ${probe.signal}: ${(probe.stderr || "").trim().split("\n")[0]}`;
@@ -46,4 +54,10 @@
     electronDir,
   );
 }
+if (probe.stdout !== version) {
+  fail(
+    `${binary} starts but reports Electron "${probe.stdout}", while the electron package is ${version}. The unpacked files belong to another Electron version.`,
+    electronDir,
+  );
+}
 console.log(`Electron ${version} is installed and starts: ${binary}`);
```

`scripts/electron-install.test.mjs`:

```diff
@@ -115,15 +115,72 @@
   );
 });

+const skipNote = "ELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download";
+
+function electronPackageCopy(prefix) {
+  const dir = mkdtempSync(path.join(tmpdir(), prefix));
+  copyFileSync(path.join(electronDir, "package.json"), path.join(dir, "package.json"));
+  copyFileSync(path.join(electronDir, "index.js"), path.join(dir, "index.js"));
+  return dir;
+}
+
+function runCheck(dir, env = {}) {
+  const base = { ...process.env };
+  delete base.ELECTRON_SKIP_BINARY_DOWNLOAD;
+  delete base.ELECTRON_OVERRIDE_DIST_PATH;
+  return spawnSync(process.execPath, [checkScript, dir], {
+    env: { ...base, ...env },
+    encoding: "utf8",
+  });
+}
+
 test("an incomplete Electron fails the install check and names the cause", () => {
-  const noPathFile = mkdtempSync(path.join(tmpdir(), "pi-gui-electron-no-path-"));
-  copyFileSync(path.join(electronDir, "package.json"), path.join(noPathFile, "package.json"));
-  copyFileSync(path.join(electronDir, "index.js"), path.join(noPathFile, "index.js"));
-  const missing = spawnSync(process.execPath, [checkScript, noPathFile], { encoding: "utf8" });
+  const noPathFile = electronPackageCopy("pi-gui-electron-no-path-");
+  const missing = runCheck(noPathFile);
   assert.equal(missing.status, 1, missing.stdout + missing.stderr);
   assert.match(missing.stderr, /Electron check failed: .*path\.txt is missing/);
   assert.ok(missing.stderr.includes(repairHint(noPathFile)), missing.stderr);
+  assert.ok(!missing.stderr.includes(skipNote), missing.stderr);

+  const skipped = runCheck(noPathFile, { ELECTRON_SKIP_BINARY_DOWNLOAD: "1" });
+  assert.equal(skipped.status, 1, skipped.stdout + skipped.stderr);
+  assert.ok(skipped.stderr.includes(repairHint(noPathFile)), skipped.stderr);
+  assert.ok(
+    skipped.stderr.includes(`${skipNote} and the repair does nothing. Unset it first.`),
+    skipped.stderr,
+  );
+
+  const emptyPathFile = electronPackageCopy("pi-gui-electron-empty-path-");
+  writeFileSync(path.join(emptyPathFile, "path.txt"), "");
+  const empty = runCheck(emptyPathFile);
+  assert.equal(empty.status, 1, empty.stdout + empty.stderr);
+  assert.ok(
+    empty.stderr.includes(
+      `Electron check failed: ${path.join(emptyPathFile, "path.txt")} is empty`,
+    ),
+    empty.stderr,
+  );
+  assert.ok(empty.stderr.includes(repairHint(emptyPathFile)), empty.stderr);
+
+  const otherVersion = electronPackageCopy("pi-gui-electron-other-version-");
+  const manifest = JSON.parse(readFileSync(path.join(otherVersion, "package.json"), "utf8"));
+  writeFileSync(
+    path.join(otherVersion, "package.json"),
+    JSON.stringify({ ...manifest, version: "0.0.0-mismatch" }),
+  );
+  copyFileSync(path.join(electronDir, "path.txt"), path.join(otherVersion, "path.txt"));
+  const mismatch = runCheck(otherVersion, {
+    ELECTRON_OVERRIDE_DIST_PATH: path.join(electronDir, "dist"),
+  });
+  assert.equal(mismatch.status, 1, mismatch.stdout + mismatch.stderr);
+  assert.ok(
+    mismatch.stderr.includes(
+      `starts but reports Electron "${electronVersion}", while the electron package is 0.0.0-mismatch`,
+    ),
+    mismatch.stderr,
+  );
+  assert.ok(mismatch.stderr.includes(repairHint(otherVersion)), mismatch.stderr);
+
   const { dist, binary } = brokenDist();
   const cannotStart = spawnSync("pnpm", ["run", "--silent", "postinstall"], {
     cwd: root,
@@ -155,6 +212,7 @@
     ].join("\n"),
   );
   const { dist, binary } = brokenDist();
+  const reportPath = path.join(fixtureDir, "report.json");
   const result = spawnSync(
     process.execPath,
     [
@@ -162,18 +220,29 @@
       "test",
       "--config",
       path.join(fixtureDir, "playwright.config.ts"),
+      "--reporter=json",
     ],
     {
       cwd: root,
-      env: { ...process.env, ELECTRON_OVERRIDE_DIST_PATH: dist },
+      env: {
+        ...process.env,
+        ELECTRON_OVERRIDE_DIST_PATH: dist,
+        PLAYWRIGHT_JSON_OUTPUT_NAME: reportPath,
+      },
       encoding: "utf8",
       timeout: 120_000,
     },
   );
   assert.notEqual(result.status, 0, result.stdout + result.stderr);
+  const report = JSON.parse(readFileSync(reportPath, "utf8"));
+  const { expected, unexpected, flaky, skipped } = report.stats;
+  assert.deepEqual(
+    { expected, unexpected, flaky, skipped },
+    { expected: 0, unexpected: 0, flaky: 0, skipped: 0 },
+  );
   assert.ok(
-    (result.stdout + result.stderr).includes(`${binary} could not start`),
-    result.stdout + result.stderr,
+    report.errors.some((error) => error.message.includes(`${binary} could not start`)),
+    JSON.stringify(report.errors),
   );
   assert.equal(existsSync(marker), false);
 });
```

## Review fix round 2

Review of PR #80 at `eab894de`. All four round 1 findings are closed. One new BLOCKING finding was reproduced and is accepted. The checkbox tasks are in `tasks.md`, section "Review fix round 2".

### Finding

| Finding                                                                                                                             | Decision | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `scripts/check-electron-install.mjs:14`: the `electronDir &&` guard drops the skip line when the electron package itself is missing | Accepted | The reviewer's fixture `/tmp/pi-pr80-review.gOGNYp/round1/missing-package` holds a byte-identical copy of the head script and no Electron package. `ELECTRON_SKIP_BINARY_DOWNLOAD=1 node .../scripts/check-electron-install.mjs` exits 1 and prints only `Electron check failed: the electron package is not installed (Cannot find module 'electron/package.json').` The approved requirement says: "If `ELECTRON_SKIP_BINARY_DOWNLOAD` is set, the message SHALL also say to unset it first". It has no exception for a missing package. |

### Decisions

- **Remove the guard:** `fail()` adds the skip line whenever `ELECTRON_SKIP_BINARY_DOWNLOAD` is non-empty, also when it prints no repair line. The line does not need a package path.
- **Keep one skip line:** the text stays `ELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download and the repair does nothing. Unset it first.` Scenario 3 quotes this exact text. For a missing package the advice still holds: `pnpm install` with the variable set installs the package but skips the binary.
- **Test placement:** the new case goes into the existing test "an incomplete Electron fails the install check and names the cause". That is scenario 3's Verified-by test, and the case falls under its requirement. The test copies the check script into an empty temp folder as `scripts/check-electron-install.mjs`. From there, no `node_modules` holds an electron package. The test runs it with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` and with `NODE_PATH` removed from the environment, so no global module path can find an Electron. It asserts exit 1, `Electron check failed: the electron package is not installed`, and the full skip line.

### Contract

No scenario changes. The WHEN/THEN text and the Verified-by commands stay as approved. The requirement "The install checks that Electron starts" already requires the skip instruction on every failure when the variable is set. Only the code and one more assertion in scenario 3's existing test change.

### Spike results

All runs used `/tmp/task-310-r2/fix`, a copy of `eab894de` with the diffs below.

| Run                                                                                                  | Result                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `node --test scripts/electron-install.test.mjs`, macOS Node 26.4.0                                   | 4 of 4 pass                                                                                                    |
| Same, macOS Node 22.24.0                                                                             | 4 of 4 pass                                                                                                    |
| Same, Linux container `node:22-bookworm` arm64, pnpm 10.25.0, Electron's runtime libraries installed | `pnpm install --frozen-lockfile` exits 0. 4 of 4 pass.                                                         |
| Same test with `NODE_PATH` set to the real `node_modules`                                            | passes, because the test removes `NODE_PATH`                                                                   |
| Mutant: `electronDir &&` guard restored                                                              | "an incomplete Electron fails the install check and names the cause" fails on the no-package assertion         |
| The reviewer's fixture with the fixed script                                                         | exits 1 and prints the not-installed message and the skip line. Without the variable, the skip line is absent. |
| ESLint and Prettier (repository config) on both files                                                | clean                                                                                                          |

### Code changes

`scripts/check-electron-install.mjs`:

```diff
@@ -11,7 +11,7 @@
   let repair = electronDir
     ? `\nTo repair: delete ${path.join(electronDir, "dist")}, then run "node install.js" in ${electronDir}.`
     : "";
-  if (electronDir && process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {
+  if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {
     repair +=
       "\nELECTRON_SKIP_BINARY_DOWNLOAD is set, so install.js skips the download and the repair does nothing. Unset it first.";
   }
```

`scripts/electron-install.test.mjs`:

```diff
@@ -148,7 +148,27 @@
   assert.ok(
     skipped.stderr.includes(`${skipNote} and the repair does nothing. Unset it first.`),
     skipped.stderr,
+  );
+
+  const noPackageRoot = mkdtempSync(path.join(tmpdir(), "pi-gui-electron-no-package-"));
+  mkdirSync(path.join(noPackageRoot, "scripts"));
+  copyFileSync(checkScript, path.join(noPackageRoot, "scripts/check-electron-install.mjs"));
+  const noPackageEnv = { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: "1" };
+  delete noPackageEnv.NODE_PATH;
+  const noPackage = spawnSync(
+    process.execPath,
+    [path.join(noPackageRoot, "scripts/check-electron-install.mjs")],
+    { env: noPackageEnv, encoding: "utf8" },
   );
+  assert.equal(noPackage.status, 1, noPackage.stdout + noPackage.stderr);
+  assert.ok(
+    noPackage.stderr.includes("Electron check failed: the electron package is not installed"),
+    noPackage.stderr,
+  );
+  assert.ok(
+    noPackage.stderr.includes(`${skipNote} and the repair does nothing. Unset it first.`),
+    noPackage.stderr,
+  );

   const emptyPathFile = electronPackageCopy("pi-gui-electron-empty-path-");
   writeFileSync(path.join(emptyPathFile, "path.txt"), "");
```
