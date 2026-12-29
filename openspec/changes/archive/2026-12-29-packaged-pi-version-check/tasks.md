# Tasks

Read `design.md` first. Run every command from the worktree root. Commit and push after each scenario that passes. Do not change the Linux and Windows code in the script.

## 1. Test first

- [x] 1.1 Run `pnpm install --frozen-lockfile`.
- [x] 1.2 Create `apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs` with the content below. Run `node --test apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs`. It must fail, and the output must hold `Packaged app has @earendil-works/pi-coding-agent 98.7.5; expected 1.8.0.`

```js
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(desktopDir, "..", "..");
const piPackage = "@earendil-works/pi-coding-agent";

function writeFile(file, content) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

test("the packaged app check rejects a pi version other than the locked one", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "pi-gui-packaged-pi-version-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  // A copy of the repository layout with its own lockfile, so the locked version is not the installed one.
  const desktop = path.join(root, "apps", "desktop");
  const script = path.join(desktop, "scripts", "assert-packaged-runtime-deps.mjs");
  mkdirSync(path.dirname(script), { recursive: true });
  copyFileSync(path.join(desktopDir, "scripts", "assert-packaged-runtime-deps.mjs"), script);
  copyFileSync(path.join(desktopDir, "package.json"), path.join(desktop, "package.json"));
  // pnpm finds the asar command through the workspace root.
  copyFileSync(path.join(repoDir, "pnpm-workspace.yaml"), path.join(root, "pnpm-workspace.yaml"));
  symlinkSync(path.join(repoDir, "node_modules"), path.join(root, "node_modules"));
  symlinkSync(path.join(desktopDir, "node_modules"), path.join(desktop, "node_modules"));
  writeFile(
    path.join(root, "pnpm-lock.yaml"),
    `importers:
  apps/desktop:
    dependencies:
      "${piPackage}":
        specifier: ^98.0.0
        version: 98.7.6(peer@1.0.0(other@2.0.0))
`,
  );

  // A stand-in app: every package is a bare manifest, and pi has another version.
  const { dependencies } = JSON.parse(readFileSync(path.join(desktopDir, "package.json"), "utf8"));
  const appFiles = path.join(root, "app-files");
  const packages = [
    ...Object.keys(dependencies),
    "@earendil-works/pi-agent-core",
    "@earendil-works/pi-ai",
    "@earendil-works/pi-tui",
  ];
  for (const name of packages) {
    const version = name === piPackage ? "98.7.5" : "1.0.0";
    writeFile(
      path.join(appFiles, "node_modules", name, "package.json"),
      JSON.stringify({ name, version }),
    );
  }
  const contents = path.join(desktop, "release", "mac-arm64", "pi-gui.app", "Contents");
  writeFile(path.join(contents, "MacOS", "pi-gui-notification-status-helper"), "");
  mkdirSync(path.join(contents, "Resources"), { recursive: true });
  execFileSync(
    "pnpm",
    ["exec", "asar", "pack", appFiles, path.join(contents, "Resources", "app.asar")],
    { cwd: desktopDir },
  );

  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: { ...process.env, PI_APP_PACKAGE_PLATFORM: "darwin", PI_APP_TEST_RELEASE_DIR: "release" },
  });

  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /Packaged app has @earendil-works\/pi-coding-agent 98\.7\.5; expected 98\.7\.6\./,
  );
});
```

## 2. Read the expected version from the lockfile

- [x] 2.1 In `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`, add `import { parse } from "yaml";` after the `semver` import. Replace `const requiredPiCodingAgentVersion = "1.8.0";` with `const requiredPiCodingAgentVersion = readLockedPiCodingAgentVersion();`. Add this function directly before `function resolveAsarPath`. Change nothing else in the file.

```js
// The lockfile holds the exact version the desktop app depends on. package.json only holds a range.
function readLockedPiCodingAgentVersion() {
  const lockfile = parse(readFileSync(path.resolve(desktopDir, "../../pnpm-lock.yaml"), "utf8"));
  const locked = lockfile.importers["apps/desktop"].dependencies[piCodingAgentPackageName].version;
  // pnpm appends the resolved peer dependencies in parentheses.
  return locked.split("(")[0];
}
```

- [x] 2.2 In the root `package.json`, add `apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs` to the file list of `test:release-helpers`, after `apps/desktop/scripts/electron-builder-nsis-fix.test.mjs`. Run `pnpm test:release-helpers`. It must exit 0.
- [x] 2.3 Run the scenario "The dependency check rejects a pi version other than the locked one" with its "Verified by" command. It must exit 0. Commit the change folder, the script, the test and `package.json`, and push.

## 3. Mac package

- [x] 3.1 Run the scenario "A freshly packaged macOS app passes the dependency check" with its "Verified by" command. It must exit 0.

## Review fix round 1

One finding, accepted. No finding is refuted.

Finding 1 (the Mac scenario writes `/tmp/pi-gui-package-dir.log`), accepted under rule 3: the check misses a failure that the review bar covers. All worktrees share that one file. If a second run overwrites it before the first run reads it, the first run reads the wrong log. A package with the "dependency not found on disk" warning then passes. The designer reproduced this with a stub `pnpm`. The command also leaves a scratch file in `/tmp`, as the reviewer says.

The reviewer proposed a log in the task's scratch folder. This plan does not use it. The spec stays after the task ends, and pi-gui deletes the scratch folder with the worktree. The command now keeps the output in a shell variable, so there is no file. The other scenarios in this spec already work this way.

The "Verified by" line of the scenario "A freshly packaged macOS app passes the dependency check" changes. Its WHEN, THEN and AND lines stay the same. `specs/packaged-app-dependencies/spec.md` in this change already has the new line. No code and no test file changes. The scenario command is the test for this fix.

- [x] R1.1 (finding 1, rule 3) Do not edit `openspec/specs/packaged-app-dependencies/spec.md`. The archive step updates it. Run the scenario "A freshly packaged macOS app passes the dependency check" with its new "Verified by" command. It must exit 0. Then commit `specs/packaged-app-dependencies/spec.md` and `tasks.md` of this change, and push.

Designer evidence. The stub runs used a fake `pnpm` that fails or prints the warning on request. Each gave the same result in `sh`, `bash`, `dash`, `zsh` and `bash -o pipefail`.

| Run of the new command | Result |
| --- | --- |
| Stub: all steps pass | exit 0 |
| Stub: packaging fails | exit 1, the version check does not run |
| Stub: packaging prints the warning on stderr | exit 1, prints the warning line, the version check does not run |
| Stub: the version check fails | exit 1 |
| Real `package:dir` and version check on macOS, in the scratch clone with the same script as this pull request | exit 0 in about 6 minutes, `/tmp/pi-gui-package-dir.log` not touched |

| Two stub runs at the same time, one with the warning and one healthy | Old command | New command |
| --- | --- | --- |
| The run with the warning | exit 0 (wrong) | exit 1 |
| The healthy run | exit 0 | exit 0 |

When packaging fails, the new command prints no build output. Run `pnpm --filter @pi-gui/desktop run package:dir` to see it.
