# Tasks

Read `design.md` first. It gives the root cause, the decision and the spike results. This change touches build tooling only. It changes no app source. Its only new tests are the two files in task R1.3. Do not edit `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`.

Run every command from the worktree root. Commit and push after each group whose scenario passes.

## 1. Local setup

- [x] 1.1 Run `pnpm install --frozen-lockfile`. If `node_modules/electron/path.txt` does not exist, create it with `printf %s 'Electron.app/Contents/MacOS/Electron' > node_modules/electron/path.txt` (see design.md, "Risks and notes"). Verify: `node -e "require('electron')"` prints nothing and exits 0.
- [x] 1.2 Save the desktop app's production package set before any change: `pnpm --dir apps/desktop list --prod --json --depth Infinity --silent > /tmp/pi-gui-prod-before.json`. Verify the file is not empty.

## 2. Upgrade electron-builder and drop the workarounds

- [x] 2.1 In `apps/desktop/package.json`, change `"electron-builder": "26.8.1"` to `"electron-builder": "26.18.1"`. Change nothing else in that file.
- [x] 2.2 In `pnpm-workspace.yaml`, delete the line `app-builder-lib@26.8.1: patches/app-builder-lib@26.8.1.patch`. Keep the `patchedDependencies:` key and its `pi-claude-bridge@0.13.2` line. Delete the file `patches/app-builder-lib@26.8.1.patch` with `git rm`.
- [x] 2.3 Run `pnpm install` (without `--frozen-lockfile`) to update `pnpm-lock.yaml`. Verify `node -p "require('./node_modules/app-builder-lib/package.json').version"` prints `26.18.1`.
- [x] 2.4 Verify the production package set did not change. Run `pnpm --dir apps/desktop list --prod --json --depth Infinity --silent > /tmp/pi-gui-prod-after.json`, then `node -e 'const fs=require("fs");const ids=f=>{const s=new Set();(function w(n){for(const [k,v] of Object.entries({...(n.dependencies||{}),...(n.optionalDependencies||{})})){const id=k+"@"+v.version;if(s.has(id))continue;s.add(id);w(v)}})(JSON.parse(fs.readFileSync(f))[0]);return [...s].sort().join("\n")};if(ids("/tmp/pi-gui-prod-before.json")!==ids("/tmp/pi-gui-prod-after.json")){console.error("production packages changed");process.exit(1)}'`. It must exit 0.
- [x] 2.5 In `apps/desktop/electron-builder.yml`, under `files:`, delete the four `from:`/`to:`/`filter:` entries and their comment lines: the `proper-lockfile/node_modules/retry` copy, the `@modelcontextprotocol/sdk/node_modules` copy, the `ajv-formats/node_modules` copy and the `credential-provider-sso/node_modules/@aws-sdk/token-providers` copy. The `files:` list then holds only `out/**/*`, `package.json`, the comment about the Claude bridge native binary and `"!**/node_modules/@anthropic-ai/claude-agent-sdk-*/**"`. Verify: `pnpm verify:release-config` exits 0.
- [x] 2.6 Run the scenario "A freshly packaged macOS app passes the dependency check" with its "Verified by" command. It must exit 0. If it fails, read `/tmp/pi-gui-package-dir.log`. Commit and push.

## 3. Integration check

- [x] 3.1 Run the scenario "The packaged app starts a thread and loads the Claude bridge" with its "Verified by" command. It must exit 0. Commit and push if anything changed.

## Review fix round 1

Both findings are about the "Verified by" lines in `specs/packaged-app-dependencies/spec.md`. Both lines now set the environment variables explicitly on the step that reads them: `PI_APP_TEST_RELEASE_DIR=release PI_APP_PACKAGE_PLATFORM=darwin` on the check, and `PI_APP_TEST_RELEASE_DIR=release` on the Playwright tests (see design.md, "Scenario commands"). R1.1 and R1.2 change no code, no test and no script. They only run the updated commands.

Why this works: A relative `release` resolves to `apps/desktop/release` in `assert-packaged-runtime-deps.mjs` (`path.resolve(desktopDir, ...)`), in `tests/helpers/electron-app.ts` (`resolvePackagedReleaseDir`) and in `tests/production/packaged-smoke.spec.ts`. That is where `package:dir` writes the app (`directories.output: release` in `electron-builder.yml`). Nothing else in the check or the two tests reads `PI_APP_*` to choose a bundle.

- [x] R1.1 (finding 1, accepted) Run the scenario "A freshly packaged macOS app passes the dependency check" with its new "Verified by" command, under an inherited override that points elsewhere: `PI_APP_TEST_RELEASE_DIR=/nonexistent PI_APP_PACKAGE_PLATFORM=win32 sh -c '<the scenario's Verified by command>'`. It must exit 0, and its last line must read `Verified packaged runtime dependencies in <worktree>/apps/desktop/release/mac-arm64/pi-gui.app/Contents/Resources/app.asar`. Commit and push.
- [x] R1.2 (finding 2, accepted) Run the scenario "The packaged app starts a thread and loads the Claude bridge" with its new "Verified by" command, the same way: `PI_APP_TEST_RELEASE_DIR=/nonexistent sh -c '<the scenario's Verified by command>'`. Both tests must pass. Commit and push if anything changed.

Why the old commands are wrong: with `PI_APP_TEST_RELEASE_DIR` (and for the check, `PI_APP_PACKAGE_PLATFORM`) inherited from the caller, the check and both tests read another bundle than the one `package:dir` just built.

Designer evidence (in the unfixed clone `/tmp/spike pkg/base`, which has no macOS bundle, with the override pointing at `/tmp/spike pkg/repo/apps/desktop/release`):
- Finding 1, old check phase: exit 0, "Verified ... win-unpacked/resources/app.asar" from the other clone. New check phase: exit 1, "app.asar not found at /private/tmp/spike pkg/base/apps/desktop/release/mac-arm64/...".
- Finding 2, old test phase: the Claude bridge test passed against the other clone's app. The smoke test failed only on the `/tmp` vs `/private/tmp` spelling of the path; the reviewer used `/private/tmp` and both passed. New test phase: both fail with "No .app bundle found under /private/tmp/spike pkg/base/apps/desktop/release".
- In this worktree, with the override pointing at the unfixed clone, the new check phase exits 0 on this worktree's `apps/desktop/release/mac-arm64` bundle, and the new test phase passes 2 of 2.

No finding is refuted.

### Coverage of the removed app-builder-lib patch (design check finding)

- [x] R1.3 Create the two test files below with exactly this content (see design.md, "Coverage of the removed patch"). Keep them as two files with one test each: each scenario runs its own file with no name filter, so a missing file fails the scenario. Then run both new scenarios' "Verified by" commands, `node --test apps/desktop/scripts/electron-builder-keychain-fix.test.mjs` and `node --test apps/desktop/scripts/electron-builder-nsis-fix.test.mjs`. Each must exit 0. Commit and push.
- [x] R1.4 In the root `package.json`, append ` apps/desktop/scripts/electron-builder-keychain-fix.test.mjs apps/desktop/scripts/electron-builder-nsis-fix.test.mjs` to the file list of the `test:release-helpers` script, after `apps/desktop/scripts/verify-linux-release.test.mjs`. Then run the scenario "The release helper tests run both patch-fix tests" with its "Verified by" command. It must exit 0. Commit and push.

`apps/desktop/scripts/electron-builder-keychain-fix.test.mjs`:

```js
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Resolve app-builder-lib the way electron-builder does: from electron-builder's own folder.
const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronBuilderPackage = createRequire(path.join(desktopDir, "package.json")).resolve(
  "electron-builder/package.json",
);
const appBuilderLibDir = path.dirname(
  createRequire(electronBuilderPackage).resolve("app-builder-lib/package.json"),
);
const requireFromAppBuilderLib = createRequire(path.join(appBuilderLibDir, "package.json"));

test("electron-builder sets the key partition list with the signing keychain password", async () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "pi-gui-keychain-"));
  process.env.ELECTRON_BUILDER_CACHE = scratch;
  const certificate = path.join(scratch, "certificate.p12");
  writeFileSync(certificate, "not a real certificate");
  const builderUtil = requireFromAppBuilderLib("builder-util");
  const calls = [];
  // Record every security call instead of running it, so the user's keychains stay untouched.
  builderUtil.exec = async (file, args) => {
    calls.push([file, ...args]);
    return "";
  };
  const { createKeychain } = requireFromAppBuilderLib("./out/codeSign/macCodeSign.js");
  await createKeychain({
    tmpDir: undefined,
    cscLink: certificate,
    cscKeyPassword: "certificate-password",
    currentDir: scratch,
  });
  const security = calls.filter(([file]) => file === "/usr/bin/security").map(([, ...args]) => args);
  const created = security.find(([command]) => command === "create-keychain");
  const partitionList = security.find(([command]) => command === "set-key-partition-list");
  assert.ok(created, "create-keychain was not called");
  assert.ok(partitionList, "set-key-partition-list was not called");
  const keychainPassword = created[created.indexOf("-p") + 1];
  assert.equal(partitionList[partitionList.indexOf("-k") + 1], keychainPassword);
});
```

`apps/desktop/scripts/electron-builder-nsis-fix.test.mjs`:

```js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Resolve app-builder-lib the way electron-builder does: from electron-builder's own folder.
const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronBuilderPackage = createRequire(path.join(desktopDir, "package.json")).resolve(
  "electron-builder/package.json",
);
const appBuilderLibDir = path.dirname(
  createRequire(electronBuilderPackage).resolve("app-builder-lib/package.json"),
);

test("the nsis per-user install keeps the known folder path", () => {
  const template = readFileSync(path.join(appBuilderLibDir, "templates", "nsis", "multiUser.nsh"), "utf8");
  const start = template.indexOf("ReadRegStr $perUserInstallationFolder");
  const end = template.indexOf('StrCpy $INSTDIR "$0\\${APP_FILENAME}"', start);
  assert.ok(start >= 0 && end > start, "per-user install block not found in multiUser.nsh");
  const block = template.slice(start, end);
  // System::Store L restores $0 and throws the known folder path away.
  assert.ok(!block.includes("System::Store"), "per-user block restores $0 with System::Store");
  // A fixed-size read past the shell's string can read unallocated memory.
  assert.ok(!block.includes("&w${NSIS_MAX_STRLEN}"), "per-user block reads a fixed-size buffer");
  assert.ok(
    block.includes("KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})"),
    "per-user block does not copy the known folder path into $0 with a bounded copy",
  );
  assert.ok(block.includes("OLE32::CoTaskMemFree(p r2)"), "per-user block does not free the shell's string");
});
```

## Review fix round 2

All three findings are accepted. None is refuted. The fixes change the THEN text and the "Verified by" lines of three scenarios in `specs/packaged-app-dependencies/spec.md`: "The macOS signing keychain is unlocked with its own password", "The NSIS per-user install keeps the known folder path" and "The release helper tests run both patch-fix tests". `spec.md` already carries the new text. The two packaged-app scenarios do not change.

Findings:
- Finding 1 (keychain test, accepted): `created[created.indexOf("-p") + 1]` is `undefined` when `-p` is last, and `partitionList[partitionList.indexOf("-k") + 1]` is `undefined` when `-k` is last. `assert.equal(undefined, undefined)` passes. Reproduced: the reviewer's mutant passes the round 1 test.
- Finding 2 (NSIS test, accepted): the test checks substrings of the raw file, so a commented-out call still counts. Reproduced: the reviewer's mutant passes the round 1 test.
- Finding 3 (release-helper scenario, accepted): the `node -e` check reads tokens of `package.json`, not what ran. Reproduced: with the names in a trailing `#` comment, the round 1 command exits 0 and neither patch test runs.
- Sibling hole found in the same pass (keychain and NSIS scenarios): `node --test <file>` exits 0 when the test is `test.skip`, `test.todo`, or not registered at all, or when a name filter excludes it. So the round 1 keychain and NSIS commands also pass without running their test.

### Fix

- Every check now reads the test runner's TAP output. It requires the exact line `ok <N> - <test name>`. A skipped test reports `ok N - name # SKIP`, a todo test reports `not ok N - name # TODO`, and a file without the test reports only the file name. None of these match the exact line. `--test-reporter=tap` must come before the file names: `node --test <files> --test-reporter=tap` ignores the flag. For `pnpm test:release-helpers` the reporter is set with `NODE_OPTIONS=--test-reporter=tap`, because pnpm appends extra arguments after the file names.
- Keychain test: a helper `flagValue(args, flag)` requires the flag exactly once, followed by a non-empty value that does not start with `-`. The test also requires exactly one `create-keychain` call and one `set-key-partition-list` call. It also requires the partition list to target the keychain file that `create-keychain` made.
- NSIS test: the test parses the template into active instructions. It drops `/* */` blocks and `;` or `#` comments. A comment that ends with `\` continues on the next line, as in NSIS. It joins continued lines and collapses spaces. The per-user block, from `ReadRegStr $perUserInstallationFolder` to `StrCpy $INSTDIR "$0\${APP_FILENAME}"`, must equal the 18 active instructions of app-builder-lib 26.18.1 exactly. A changed comment still passes. electron-builder is pinned to exactly 26.18.1, so an upgrade must update this list, and that is the point at which the block should be re-read.

### Tasks

- [x] R2.1 Replace `apps/desktop/scripts/electron-builder-keychain-fix.test.mjs` with exactly the content below. Then run the scenario "The macOS signing keychain is unlocked with its own password" with its "Verified by" command. It must exit 0. Commit and push.
- [x] R2.2 Replace `apps/desktop/scripts/electron-builder-nsis-fix.test.mjs` with exactly the content below. Then run the scenario "The NSIS per-user install keeps the known folder path" with its "Verified by" command. It must exit 0. Commit and push.
- [x] R2.3 Do not change the root `package.json`. Run the scenario "The release helper tests run both patch-fix tests" with its "Verified by" command. It must exit 0. Commit and push if anything changed.

`apps/desktop/scripts/electron-builder-keychain-fix.test.mjs` (round 2):

```js
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Resolve app-builder-lib the way electron-builder does: from electron-builder's own folder.
const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronBuilderPackage = createRequire(path.join(desktopDir, "package.json")).resolve(
  "electron-builder/package.json",
);
const appBuilderLibDir = path.dirname(
  createRequire(electronBuilderPackage).resolve("app-builder-lib/package.json"),
);
const requireFromAppBuilderLib = createRequire(path.join(appBuilderLibDir, "package.json"));

// Returns the value that follows `flag`. The flag must appear exactly once and be followed by a real value.
function flagValue(args, flag) {
  const positions = args.flatMap((arg, index) => (arg === flag ? [index] : []));
  assert.equal(positions.length, 1, `${args[0]} must pass ${flag} exactly once: ${JSON.stringify(args)}`);
  const value = args[positions[0] + 1];
  assert.equal(typeof value, "string", `${args[0]} passes ${flag} with no value: ${JSON.stringify(args)}`);
  assert.ok(
    value.length > 0 && !value.startsWith("-"),
    `${args[0]} passes ${flag} with no real value: ${JSON.stringify(args)}`,
  );
  return value;
}

test("electron-builder sets the key partition list with the signing keychain password", async () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "pi-gui-keychain-"));
  process.env.ELECTRON_BUILDER_CACHE = scratch;
  const certificate = path.join(scratch, "certificate.p12");
  writeFileSync(certificate, "not a real certificate");
  const builderUtil = requireFromAppBuilderLib("builder-util");
  const calls = [];
  // Record every security call instead of running it, so the user's keychains stay untouched.
  builderUtil.exec = async (file, args) => {
    calls.push([file, ...args]);
    return "";
  };
  const { createKeychain } = requireFromAppBuilderLib("./out/codeSign/macCodeSign.js");
  await createKeychain({
    tmpDir: undefined,
    cscLink: certificate,
    cscKeyPassword: "certificate-password",
    currentDir: scratch,
  });
  const security = calls.filter(([file]) => file === "/usr/bin/security").map(([, ...args]) => args);
  const created = security.filter(([command]) => command === "create-keychain");
  const partitionLists = security.filter(([command]) => command === "set-key-partition-list");
  assert.equal(created.length, 1, `expected one create-keychain call: ${JSON.stringify(security)}`);
  // One certificate is imported, so its key partition list is set once.
  assert.equal(partitionLists.length, 1, `expected one set-key-partition-list call: ${JSON.stringify(security)}`);
  const keychainPassword = flagValue(created[0], "-p");
  const keychainFile = created[0].at(-1);
  assert.ok(keychainFile.endsWith(".keychain"), `create-keychain does not end with the keychain file: ${JSON.stringify(created[0])}`);
  assert.equal(flagValue(partitionLists[0], "-k"), keychainPassword);
  assert.equal(partitionLists[0].at(-1), keychainFile);
});
```

`apps/desktop/scripts/electron-builder-nsis-fix.test.mjs` (round 2):

```js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Resolve app-builder-lib the way electron-builder does: from electron-builder's own folder.
const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const electronBuilderPackage = createRequire(path.join(desktopDir, "package.json")).resolve(
  "electron-builder/package.json",
);
const appBuilderLibDir = path.dirname(
  createRequire(electronBuilderPackage).resolve("app-builder-lib/package.json"),
);

// The per-user install block of app-builder-lib 26.18.1, one instruction per entry, comments left out.
const expectedPerUserBlock = [
  'ReadRegStr $perUserInstallationFolder HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation',
  '${if} $perUserInstallationFolder != ""',
  "StrCpy $INSTDIR $perUserInstallationFolder",
  "${else}",
  'StrCpy $0 "$LocalAppData\\Programs"',
  "Push $1",
  "Push $2",
  "StrCpy $2 0",
  `System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'`,
  "${If} $1 == 0",
  "System::Call 'KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})p'",
  "${endif}",
  "${If} $2 != 0",
  "System::Call 'OLE32::CoTaskMemFree(p r2)'",
  "${endif}",
  "Pop $2",
  "Pop $1",
  'StrCpy $INSTDIR "$0\\${APP_FILENAME}"',
];

// Returns the script's instructions without comments: `/* ... */` blocks, and `;` or `#` where a word
// starts outside quotes, up to the end of the line (or further, when the line ends with a backslash).
// Joins lines that end with a backslash. Collapses spaces.
function activeInstructions(script) {
  const lines = [];
  let line = "";
  let quote = null;
  for (let i = 0; i < script.length; i += 1) {
    const char = script[i];
    if (quote) {
      line += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === "/" && script[i + 1] === "*") {
      const end = script.indexOf("*/", i + 2);
      i = end < 0 ? script.length : end + 1;
      line += " ";
      continue;
    }
    if ((char === ";" || char === "#") && (line.length === 0 || /\s$/.test(line))) {
      // A comment that ends with a backslash continues on the next line.
      while (i + 1 < script.length && (script[i + 1] !== "\n" || script[i] === "\\")) i += 1;
      continue;
    }
    if (char === "\\" && script[i + 1] === "\n") {
      i += 1;
      line += " ";
      continue;
    }
    if (char === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    if (char === "'" || char === '"' || char === "`") quote = char;
    line += char;
  }
  lines.push(line);
  return lines.map((entry) => entry.replace(/\s+/g, " ").trim()).filter((entry) => entry.length > 0);
}

test("the nsis per-user install keeps the known folder path", () => {
  const template = readFileSync(path.join(appBuilderLibDir, "templates", "nsis", "multiUser.nsh"), "utf8");
  const instructions = activeInstructions(template);
  const start = instructions.indexOf(expectedPerUserBlock[0]);
  assert.ok(start >= 0, "no active per-user install block in multiUser.nsh");
  const end = instructions.indexOf(expectedPerUserBlock.at(-1), start);
  assert.ok(end > start, "the per-user install block does not end by setting $INSTDIR from $0");
  // Comments may change; the active instructions must be exactly the fixed ones.
  assert.deepEqual(instructions.slice(start, end + 1), expectedPerUserBlock);
});
```

### Designer evidence

All runs were in clones outside the worktree. The fixed clone has app-builder-lib 26.18.1; the unchanged clone has 26.8.1. Each mutation was applied to the clone's `node_modules/app-builder-lib` (or its root `package.json`), then restored, and `cmp` confirmed the restore. "Old" means the committed test files and the current "Verified by" lines; "new" means the round 2 files and lines above. Each new command takes about 0.1-0.6 s (keychain 0.24 s, NSIS 0.13 s, release helpers 0.54 s).

Keychain (`out/codeSign/macCodeSign.js` in 26.18.1):

| Mutation | Old | New |
| --- | --- | --- |
| None (real 26.18.1) | exit 0 | exit 0 |
| Reviewer: `-p` and `-k` last, with no values | exit 0 | exit 1 |
| Empty keychain password everywhere | exit 0 | exit 1 |
| `-k` twice, the second with the certificate password | exit 0 | exit 1 |
| A second `set-key-partition-list` call with the certificate password | exit 0 | exit 1 |
| `set-key-partition-list` targets another keychain file | exit 0 | exit 1 |
| `-k` removed; `-p` removed; `-k` last after a valid `-p`; `-k` followed by a flag; `-p` followed by a flag; `-k` gets the certificate password | exit 1 | exit 1 |
| Plain 26.8.1 (patch reversed) | exit 1 | exit 1 |

NSIS (`templates/nsis/multiUser.nsh` in 26.18.1):

| Mutation | Old | New |
| --- | --- | --- |
| None (real 26.18.1) | exit 0 | exit 0 |
| Only a comment changed, including `;` and `#` inside it | exit 0 | exit 0 |
| Reviewer: both calls commented with `#` | exit 0 | exit 1 |
| Both calls commented with `;` | exit 0 | exit 1 |
| Copy call in a one-line or a multi-line `/* */` block | exit 0 | exit 1 |
| Copy call after `;` or `#` on the `${If}` line | exit 0 | exit 1 |
| Copy call swallowed by a comment that ends with `\` | exit 0 | exit 1 |
| Copy call inside `!if 0` ... `!endif` | exit 0 | exit 1 |
| Guard changed to `${If} $1 == 1` | exit 0 | exit 1 |
| `$0` overwritten after the copy | exit 0 | exit 1 |
| Free call commented, copy active | exit 0 | exit 1 |
| End anchor `StrCpy $INSTDIR ...` commented out | exit 0 | exit 1 |
| `System::Store S`/`L` put back; fixed-size read put back | exit 1 | exit 1 |
| Plain 26.8.1 (patch reversed) | exit 1 | exit 1 |
| 26.8.1 with our old patch | exit 0 | exit 1 (upstream's fixed block differs from our patch; not a supported setup after this change) |

Test file mutations, for both the keychain and the NSIS file:

| Mutation | Old | New |
| --- | --- | --- |
| `test.skip(...)` | exit 0 | exit 1 |
| `test.todo(...)` | exit 0 | exit 1 |
| Test not registered (`if (false) test(...)`) | exit 0 | exit 1 |
| File absent | exit 1 | exit 1 |

Release helpers (root `package.json` `test:release-helpers` in the fixed clone, round 2 test files present):

| Script | Old | New |
| --- | --- | --- |
| R1.4 applied (today's committed script) | exit 0 | exit 0 |
| Reviewer: both names in a trailing `#` comment | exit 0 | exit 1 |
| Both files listed, `--test-name-pattern=GitHub` added | exit 0 | exit 1 |
| Both files listed, `--test-skip-pattern` on both tests | exit 0 | exit 1 |
| Names only echoed after the suite, files not listed | exit 0 | exit 1 |
| Both files listed, script forces `--test-reporter=spec` | exit 0 | exit 1 (fails closed) |
| Both files listed, keychain test `test.skip` | exit 0 | exit 1 |
| Both files listed, NSIS test `test.todo` | exit 0 | exit 1 |
| Another failing test added, script ends with `\|\| true` | exit 0 | exit 1 |
| Keychain bug put back, script ends with `\|\| true` | exit 0 | exit 1 |
| No patch-fix file listed; only one of the two listed | exit 1 | exit 1 |

What remains outside these checks:
- The NSIS check reads source, so it cannot see changes outside the per-user block, such as a redefined `NSIS_MAX_STRLEN`. Running the installer needs Windows.
- A different test file that registers a passing test under the same name would satisfy the TAP line. That is a change to the test files themselves, which R2.1 and R2.2 fix by exact content.
