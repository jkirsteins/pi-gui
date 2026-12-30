# Design

## Context

`pnpm --filter @pi-gui/desktop run verify:packaged-runtime-deps` runs `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`. The script extracts `app.asar`, walks the dependency graph from the pi packages, and checks that each dependency resolves to a version that satisfies its parent's range.

The repository uses pnpm with `node-linker=hoisted` (`.npmrc`). The desktop app is a workspace package in `apps/desktop`. electron-builder 26.8.1 packages it, with a local patch on `app-builder-lib` 26.8.1.

## Reproduction

Packaged from this worktree at f5db7c72 with `pnpm --filter @pi-gui/desktop run package:dir` (2 min 11 s). The check failed in 10 s with these 5 mismatches:

```
node_modules/@aws-sdk/credential-provider-sso/package.json (3.973.15) requires @aws-sdk/token-providers@3.1129.0; packaged resolution is 3.1127.0
node_modules/@aws-sdk/client-bedrock-runtime/package.json (3.1127.0) requires @aws-sdk/credential-provider-node@^3.972.82; packaged resolution is 3.972.61
node_modules/@earendil-works/pi-coding-agent/package.json (1.8.0) requires cross-spawn@7.1.2; packaged resolution is 7.0.6
node_modules/@earendil-works/pi-coding-agent/package.json (1.8.0) requires minimatch@11.0.9; packaged resolution is 11.0.3
node_modules/@earendil-works/pi-mcp/package.json (1.8.0) requires cross-spawn@7.1.2; packaged resolution is 7.0.6
```

electron-builder also logged this warning during packaging:

```
dependency not found on disk  dependencies=["parse5@6.0.1","retry@0.12.0","ws@8.20.0","cross-spawn@7.1.2","lru-cache@7.18.3","@aws-sdk/credential-provider-node@3.972.83","cross-spawn@7.1.2","minimatch@11.0.9","ansi-regex@5.0.1","ansi-regex@5.0.1","@aws-sdk/token-providers@3.1129.0","data-uri-to-buffer@6.0.2","ansi-regex@5.0.1","content-type@1.0.5","ip-address@10.1.0","@types/unist@2.0.11","ajv@8.18.0","escape-string-regexp@5.0.0","json-schema-traverse@1.0.0"]
```

## Root cause

pnpm installs every required version correctly. electron-builder drops the nested ones.

Where the required versions are on disk, and why the packaged app gets another one:

| Mismatch                                                          | Required version on disk                                                                             | Top-level version that wins in the app                                                   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `cross-spawn` for `pi-coding-agent` and `pi-mcp`                  | 7.1.2 in `node_modules/@earendil-works/pi-coding-agent/node_modules/` and `.../pi-mcp/node_modules/` | 7.0.6, the desktop app's own direct dependency                                           |
| `minimatch` for `pi-coding-agent`                                 | 11.0.9 in `node_modules/@earendil-works/pi-coding-agent/node_modules/`                               | 11.0.3, the desktop app's own direct dependency (`apps/desktop/node_modules/minimatch`)  |
| `@aws-sdk/credential-provider-node` for `client-bedrock-runtime`  | 3.972.83 in `node_modules/@aws-sdk/client-bedrock-runtime/node_modules/`                             | 3.972.61, the desktop app's direct dependency `^3.972.42` (`apps/desktop/node_modules/`) |
| `@aws-sdk/token-providers` for `credential-provider-sso` 3.973.15 | 3.1129.0 in `node_modules/@aws-sdk/credential-provider-sso/node_modules/`                            | 3.1127.0, pinned exactly by both the desktop app and `client-bedrock-runtime`            |

All four follow the same path through `app-builder-lib` 26.8.1 (`out/node-module-collector/`):

1. The pnpm collector runs `pnpm list --prod --json --depth Infinity` in `apps/desktop`. With `node-linker=hoisted`, pnpm reports paths in a virtual store that does not exist, for example `node_modules/.pnpm/cross-spawn@7.1.2/node_modules/cross-spawn`. Checked: all four paths are missing on disk.
2. The collector then calls `locatePackageVersion` with `parentDir` set to `apps/desktop`, not to the parent package's folder. That search looks in `apps/desktop/node_modules`, then upward (`<root>/node_modules`), then downward in `apps/desktop/node_modules` only. It never looks in `<root>/node_modules/<parent>/node_modules`, where the nested versions are.
3. It falls back to the missing `.pnpm` path, logs "dependency not found on disk", and leaves the package out (`_getNodeModules` in `nodeModulesCollector.js`).
4. In the packaged app, Node resolves the parent's dependency upward and finds the top-level version.

The brief's guess ("hoisting keeps one version and drops a nested copy") is right in effect. The precise cause is electron-builder's pnpm collector, not pnpm.

The check script itself names the symptom in its comment: "electron-builder can omit hoisted pnpm dependencies". The repository already works around the same bug by hand in `electron-builder.yml` (four `files` copies with comments like "The pnpm collector drops this nested version"). One of them, the `token-providers` copy, has gone stale. It writes into `client-bedrock-runtime/node_modules/@aws-sdk/credential-provider-sso/`, but the current layout puts `credential-provider-sso` 3.973.15 at the top level. So the copy no longer fixes anything.

The check only walks from the pi packages, so it sees 5 of the 19 dropped versions. Others are dropped too. For example, `ip-address` is missing from the app entirely.

## Decision

Upgrade `electron-builder` from 26.8.1 to 26.18.1 (latest on the `v26` tag). Remove the local `app-builder-lib` patch. Remove the four hand-written `files` copies.

- `app-builder-lib` 26.18.1 rewrote the pnpm collector. It detects the hoisted layout from disk. For a workspace package it also searches the workspace root, including a downward search for "version-conflicted nested deps".
- Both hunks of `patches/app-builder-lib@26.8.1.patch` are in 26.18.1. `out/codeSign/macCodeSign.js` passes `keychainPassword` to `set-key-partition-list` (lines 159-170). `templates/nsis/multiUser.nsh` uses `Push`/`Pop` and `lstrcpynW` for the per-user folder. So the patch has nothing left to do.
- With the fixed collector, the four `files` copies add nothing but README and test files, plus one empty stray folder (spike 2). They are workarounds for this same bug, so they go.
- `assert-packaged-runtime-deps.mjs` does not change. The user ruled out weakening the check.

## Alternatives considered

- **Align the desktop app's direct dependency pins** (`cross-spawn` 7.1.2, `minimatch` 11.0.9, `@aws-sdk/credential-provider-node` 3.972.82). Rejected. It cannot fix `token-providers`: `client-bedrock-runtime` pins 3.1127.0 exactly and `credential-provider-sso` pins 3.1129.0 exactly, so both versions must be in the app and one must be nested. It also breaks again at the next pi upgrade and leaves the other 14 dropped versions.
- **Extend the local patch of the 26.8.1 collector.** Rejected. It would rebuild a fix that upstream already ships, and grow a patch the repository must carry.
- **Add more `files` copies.** Rejected. They are tied to one layout. The existing `token-providers` copy shows that they go stale silently.

## Spikes

All spikes ran in clones outside the worktree, under `/tmp/spike pkg/` (a path with a space, like the worktree), on macOS arm64 with Node 26.4.0 and pnpm 10.25.0.

| Spike | Change                                                                                                                                                                                                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | None (this worktree, f5db7c72)                                                                                                                                                                            | Check fails with the 5 mismatches above. Packaging logs 19 "not found on disk" versions.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 1     | `electron-builder` 26.18.1, patch removed, `pnpm install`                                                                                                                                                 | Packaging 2 min 5 s, no "not found on disk" warning. Check exits 0 in 11 s. Packaged smoke test passes. The desktop app's production package set (`pnpm list --prod`) is the same 450 `name@version` entries as before.                                                                                                                                                                                                                                                                                                           |
| 2     | Spike 1 plus the four `files` copies removed                                                                                                                                                              | Check exits 0. The packaged tree equals spike 1 except README and test files and the empty folder `client-bedrock-runtime/node_modules/@aws-sdk/credential-provider-sso/`. In the app, the MCP SDK and `ajv-formats` resolve `ajv` 8.18.0, `proper-lockfile` resolves `retry` 0.12.0, `credential-provider-sso` resolves `token-providers` 3.1129.0 and `client-bedrock-runtime` resolves 3.1127.0. Packaged smoke, packaged Claude bridge and packaged MCP status tests pass (3 + 1 tests). `pnpm verify:release-config` passes. |
| 3     | Linux dir build on this Mac (`--linux --dir --config.npmRebuild=false`)                                                                                                                                   | Unchanged clone: the Linux check fails with the same 5 mismatches. Spike 2: the Linux check exits 0.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 4     | Windows x64 dir build on this Mac: `node scripts/package-windows.mjs --win --dir --x64 --publish never --config.npmRebuild=false` in `apps/desktop`, then `pnpm run verify:packaged-runtime-deps:windows` | Unchanged clone: packaging (34 s) logs the same 19 "not found on disk" versions, and the Windows check fails in 10 s with the same 5 mismatches. Spike 2: packaging (34 s) logs no such warning, and the Windows check exits 0 in 10 s ("Verified packaged runtime dependencies in .../release/win-unpacked/resources/app.asar").                                                                                                                                                                                                 |

Only signed native binaries differ in content between spike 0 and spike 1, because each build signs them again.

## Linux and Windows

The fix is shared. electron-builder picks the pnpm collector by package manager, not by platform, and `electron-builder.yml` is shared. Spikes 3 and 4 show that the Linux and Windows checks both fail before the fix with the same 5 mismatches, and both pass after it.

Both builds ran on this Mac with `--config.npmRebuild=false`, so native modules such as `node-pty` were not rebuilt for the target platform. The repository's own `package:win` script uses the same flag. The dependency check only needs the JavaScript dependency tree and the presence of a `.node` file, so this does not affect the result. The packaged Linux and Windows apps were not started. Neither check is an acceptance test of this change. The CI jobs `desktop-package-linux` and the Windows job run them, but this fork has no CI runs on record.

## Risks and notes

- `electron-builder-squirrel-windows` stays at 26.8.1. pnpm installs it as a peer of `app-builder-lib`, and it keeps its own unpatched `app-builder-lib` 26.8.1 in `node_modules/electron-builder-squirrel-windows/node_modules/`. The app does not use the Squirrel target (Windows targets are NSIS and portable), so this is harmless. A broad `pnpm update` did not move it and changed other dev packages, so the change leaves it.
- The lockfile diff mostly touches build tools: electron-builder, its libraries and their dependencies. The PR review also found type-only moves: `@types/node` on the `video` package's Remotion/Webpack path, and Electron's `@types/keyv`. Spike 1 and the review confirmed the desktop app's production package set does not change. This is evidence only. The contract's packaged-app scenarios cover the runtime result.
- macOS notarization is skipped locally before and after ("`notarize` options were unable to be generated"), because there are no credentials. The release signing path is not exercised here. It is out of scope.
- Environment: after `pnpm install` in this worktree, `node_modules/electron/dist/` exists but `node_modules/electron/path.txt` does not. `node node_modules/electron/install.js` exits 0 without writing it under Node 26.4.0. The Playwright tests then fail with "Electron failed to install correctly". Writing the file by hand fixes it (task 1.1). This is a local setup step, not a repository change.
- node-gyp warns that the worktree path has a space. The warning appears before and after the change, and `node-pty` still builds.

## Coverage of the removed patch

The deleted `patches/app-builder-lib@26.8.1.patch` fixed two bugs. Two test files check that both fixes are in the `app-builder-lib` that electron-builder loads: `apps/desktop/scripts/electron-builder-keychain-fix.test.mjs` and `apps/desktop/scripts/electron-builder-nsis-fix.test.mjs`. Each file holds one test. Each test resolves `electron-builder` from `apps/desktop`, then `app-builder-lib` from electron-builder's own folder. So it checks the copy that packaging uses, not the old 26.8.1 copy nested under `electron-builder-squirrel-windows`.

- **macOS keychain: behavioural check.** The test calls the real `createKeychain` from `out/codeSign/macCodeSign.js`. It replaces `exec` of the `builder-util` that `app-builder-lib` loads with a recorder, so every `security` call is recorded and none runs. It sets `ELECTRON_BUILDER_CACHE` to a scratch folder, because `createKeychain` copies a root-certificate keychain there. A helper `flagValue(args, flag)` requires a flag exactly once, followed by a non-empty value that does not start with `-`. The test requires one `create-keychain` call and one `set-key-partition-list` call (one certificate is imported). It requires the `-k` value to equal the `-p` value, and the partition list to target the keychain file that `create-keychain` made. A real run with `security` was rejected: `createKeychain` and its root-certificate step rewrite the user's keychain search list (`security list-keychains -d user -s ...`), which a test must not do on a developer machine. The recorder runs the real argument logic, which is exactly what the patch changed. After all spikes, `security list-keychains -d user` still lists only `login.keychain-db`.
- **Windows NSIS: source check.** The bug only shows when the installer runs on Windows. Two things went wrong in 26.8.1: `System::Store L` restored `$0` and threw the known-folder path away, and `*$2(&w${NSIS_MAX_STRLEN} .s)` read a fixed-size buffer past the shell's string. This Mac has no `wine`, and `makensis` only compiles the script, it does not run it. `makensis` is not installed by `pnpm install` either: electron-builder downloads it only when it builds an NSIS target. So the test reads `templates/nsis/multiUser.nsh` itself and keeps only the instructions makensis 3.04 would see. It follows the reading rules in the makensis 3.04 source (`Source/utf.cpp` `NStreamLineReader::ReadLine`, `Source/script.cpp` `parseScript` and `doParse`, `Source/lineparse.cpp` `LineParser::doline`):
  - A line ends at CR or LF. CR LF and LF CR each end one line, and CR alone ends a line.
  - Spaces and tabs at both ends of a line are dropped. A line that then ends with `\` continues: the backslash is dropped and the next line is appended with no separator. This also happens inside a comment, so a comment that ends with `\` hides the next line, whatever the line ending and even with spaces after the backslash.
  - A token is a run of characters up to a space or a tab, or a string between double quotes, single quotes or backticks. Inside a string, `$\` followed by a quote character or a backtick is an escape and does not end the string.
  - At the start of a token, `;` or `#` comments out the rest of the joined line, and `/*` comments out everything up to the next `*/`, across lines. Elsewhere in a token these characters are literal.
  - Each instruction is its tokens joined by one space.
  - In UTF-8 files makensis also ends a line at form feed and vertical tab, and in ANSI files it does not. The test refuses any control character other than tab, CR and LF, so its result never depends on that mode.

  The real makensis 3.04 binary (the one electron-builder downloads, run with `-PPO`) checked these rules. See "Evidence". The per-user block, from `ReadRegStr $perUserInstallationFolder` to `StrCpy $INSTDIR "$0\${APP_FILENAME}"`, must then equal the 18 active instructions of app-builder-lib 26.18.1 exactly. A changed comment still passes. An exact list is used because rules about single lines (call present, no `System::Store`) still let a changed guard or an overwrite of `$0` through. electron-builder is pinned to exactly 26.18.1, so an upgrade must update the list, and that is the point at which the block should be read again. Upstream's block is not identical to our old patch (it also sets `$2` to 0 first and frees the string when the call fails), so 26.8.1 with the old patch fails this test. That setup no longer exists after this change.

### How the scenario commands read the results

`node --test <file>` exits 0 when its test is `test.skip`, `test.todo`, not registered, or excluded by a name filter. So exit code 0 alone does not prove the test ran. Every patch-fix scenario command therefore reads the test runner's TAP output and requires the exact line `ok <N> - <test name>`:

- A skipped test reports `ok N - <name> # SKIP`, and a todo test reports `not ok N - <name> # TODO`. Neither matches the exact line.
- A file that registers no test reports only `ok 1 - <file name>`.
- `--test-reporter=tap` must come before the file names. `node --test <files> --test-reporter=tap` ignores the flag and prints the spec report.
- `pnpm test:release-helpers` appends extra arguments after the file names, so its scenario sets the reporter with `NODE_OPTIONS=--test-reporter=tap`. If the script ever forces another reporter, the TAP lines are missing and the scenario fails.
- The release-helper scenario also fails when any line reads `not ok`, so a failing test hidden by `|| true` in the script still fails it.
- Each command keeps the TAP output in a shell variable: `out=$(node --test ...)`. The `&&` after it passes on node's exit status, because an assignment with a command substitution exits with that command's status. The output never touches a file, so two runs at the same time cannot read each other's output (review fix round 3). There is no temp file to name, share or clean up.
- The commands do not pipe node straight into grep. Without `pipefail`, a pipe reports only grep's status: a file whose named test passes but whose other test fails makes node exit 1, and `node ... | grep -q ...` still exits 0. `pipefail` is not in every POSIX `sh`. With `pipefail`, `grep -q` can also stop reading early, so the writer gets SIGPIPE and the pipe fails on a correct run. So the commands print the variable into grep, and grep reads all of it with its output sent to `/dev/null` instead of `-q`. The commands exit 0 on a correct run under `sh`, `bash`, `dash` and `zsh`, also with `pipefail` set where the shell supports it.

### Evidence

Spike 5 (round 1 layout) and the round 2 and round 3 mutation spikes ran in clones outside the worktree. The fixed clone has app-builder-lib 26.18.1; the unchanged clone has 26.8.1. Each mutation was applied to the clone's `node_modules/app-builder-lib`, its test files or its root `package.json`, and then restored, and `cmp` confirmed each restore. Every result below uses the scenario commands as written in the spec: each was extracted from `spec.md` and is byte-identical to the spiked command.

| Setup                                                             | Keychain | NSIS   | Release helpers           |
| ----------------------------------------------------------------- | -------- | ------ | ------------------------- |
| Real 26.18.1, both files in `test:release-helpers`                | exit 0   | exit 0 | exit 0 (29 tests, 0 fail) |
| Plain 26.8.1 (patch reversed)                                     | exit 1   | exit 1 | -                         |
| Test file absent, `test.skip`, `test.todo`, or no test registered | exit 1   | exit 1 | exit 1 (skip, todo)       |

Mutations that the round 1 checks passed and the current checks fail (exit 1):

- **Keychain:**
  - `-p` and `-k` last, with no values (the reviewer's mutant).
  - An empty keychain password.
  - `-k` given twice.
  - A second `set-key-partition-list` call with the certificate password.
  - A partition list on another keychain file.
- **NSIS:**
  - Both calls commented with `#` (the reviewer's mutant) or with `;`.
  - The copy call in a one-line or multi-line `/* */` block.
  - The copy call after `;` or `#` on the `${If}` line.
  - The copy call swallowed by a comment that ends with `\`.
  - The copy call inside `!if 0` ... `!endif`.
  - The guard changed to `${If} $1 == 1`.
  - `$0` overwritten after the copy.
  - The free call commented out.
  - The end line `StrCpy $INSTDIR ...` commented out.
  - A comment-only change still passes.
- **Release helpers:**
  - Both names in a trailing `#` comment (the reviewer's mutant).
  - `--test-name-pattern` or `--test-skip-pattern` excluding the patch tests.
  - The names only echoed, with the files not listed.
  - A forced spec reporter.
  - A patch test skipped or marked todo.
  - Another failing test, or the keychain bug, hidden by `|| true`.

Mutations that the round 2 checks passed and the current checks fail (exit 1). Each was applied to the real 26.18.1 `multiUser.nsh`:

- A `#` comment ending in `\` before the copy call, with the file saved as CRLF (the reviewer's mutant). The same with only that line ending in CRLF in an LF file.
- A `#` comment ending in `\` and spaces before the copy call, LF.
- A `;` comment ending in `\` before the copy call, CRLF.
- A form feed in a comment (refused).

These also fail (exit 1): the same continued comment in a CR-only file, with an LF CR break, or with LF on that line in a CRLF file; a `${If}` line ending in `\` that swallows the copy, CRLF; a multi-line `/* */` around the copy in a CRLF or CR-only file. All round 1 and round 2 mutations above still fail. The real 26.18.1 file passes as LF, as CRLF and as CR-only; the round 2 test failed the CR-only copy.

The parser was compared with the real makensis 3.04 macOS binary, run with `-PPO` and `NSISDIR` set to the same NSIS 3.0.4.1 bundle. Each of 24 probe scripts puts `!error "ACTIVE"` after a candidate hiding construct, and makensis prints `!error: ACTIVE` only when that line is active. The cases cover all the line endings above, `;` and `#` comments ending in `\` with and without trailing spaces or a tab, chains of continued comments, an empty line after a continued comment, an instruction ending in `\`, `/* */` across CRLF and CR lines, `/*` in the middle of a token, a trailing `;` comment, `#` in the middle of a token, `;` inside a string, `$\"` inside a string, and leading tabs. The parser agreed with makensis in all 24. The round 2 parser disagreed in 9, and in 6 of them it called a hidden line active.

The race in the round 2 commands was reproduced and fixed. Two copies of the fixed clone ran each command at the same time, one healthy and one with both patch tests skipped. A `grep` wrapper held the skipped run's read until the healthy run had finished, as in the review:

| Command         | Skipped run, round 2 command         | Skipped run, current command | Healthy run |
| --------------- | ------------------------------------ | ---------------------------- | ----------- |
| Keychain        | exit 0 (read the healthy run's file) | exit 1                       | exit 0      |
| NSIS            | exit 0                               | exit 1                       | exit 0      |
| Release helpers | exit 0                               | exit 1                       | exit 0      |

Without the wrapper, 10 free-running parallel pairs of each current command gave exit 1 for every skipped run and exit 0 for every healthy run.

### Limits

- The NSIS check reads source. It cannot see a change outside the per-user block, such as a redefined `NSIS_MAX_STRLEN`, and it does not run the installer. Running the installer needs Windows.
- The NSIS parser follows makensis 3.04, the version electron-builder 26.18.1 downloads. It does not expand `!define` values or macros. Inside the block that is covered by the exact list, but a define changed outside the block is not seen.
- A different test file that registers a passing test under the same name would satisfy the TAP line. That needs a change to the test files themselves. The tasks fix both files by exact content.

## Scenario coverage

Each change in the proposal maps to the scenarios that fail when it is wrong:

| Change                                                                   | Scenarios                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `electron-builder` 26.18.1 and the lockfile                              | "A freshly packaged macOS app passes the dependency check". With 26.8.1 the packaging log has "dependency not found on disk" and the check finds the 5 mismatches.                                                                       |
| Delete the `app-builder-lib` patch and its `pnpm-workspace.yaml` entry   | "The macOS signing keychain is unlocked with its own password" and "The NSIS per-user install keeps the known folder path". Both fail on 26.8.1 without the patch.                                                                       |
| Remove the `proper-lockfile` `retry` copy and the `token-providers` copy | "A freshly packaged macOS app passes the dependency check". The check walks `proper-lockfile`, `credential-provider-sso` and `client-bedrock-runtime`, and the log grep fails on any dropped version.                                    |
| Remove the MCP SDK and `ajv-formats` copies                              | "A freshly packaged macOS app passes the dependency check", through the log grep: the old collector drops `ajv@8.18.0` and `json-schema-traverse@1.0.0`. Also "The packaged app starts a thread and loads the Claude bridge", see below. |
| The two test files                                                       | Their own two scenarios. They fail when the file is missing or its test is skipped, todo or not registered.                                                                                                                              |
| `test:release-helpers` in the root `package.json`                        | "The release helper tests run both patch-fix tests". It fails unless the suite's output reports both patch tests as passed, and when any test fails.                                                                                     |

The check does not walk the Claude bridge, so it cannot see the MCP SDK's dependencies. The Claude bridge test covers them. `pi-claude-bridge/src/index.ts` statically imports `./mcp-server.js`. That file imports `@modelcontextprotocol/sdk/server/mcp.js`, which imports `server/index.js`, and that imports `validation/ajv-provider.js`, which imports `ajv` and `ajv-formats`. So loading the bridge loads both. In a copy of the fixed app tree with `ajv` removed, as the old collector leaves it, importing `server/mcp.js` fails with "Cannot find package 'ajv'". The bridge extension would then not load, and the test's `claude-bridge` model check would fail.

## Scenario commands

The check script reads `PI_APP_TEST_RELEASE_DIR` and `PI_APP_PACKAGE_PLATFORM`, and the packaged tests read `PI_APP_TEST_RELEASE_DIR`, to choose which bundle to open. If the caller's environment sets them, the check and the tests open another bundle than the one `package:dir` just built, and can pass on it (review fix round 1). So each "Verified by" command sets them on the step that reads them: `PI_APP_TEST_RELEASE_DIR=release PI_APP_PACKAGE_PLATFORM=darwin` on the check, and `PI_APP_TEST_RELEASE_DIR=release` on the Playwright tests. A relative `release` resolves to `apps/desktop/release` in the check script, in `tests/helpers/electron-app.ts` and in `packaged-smoke.spec.ts`. `package:dir` writes there (`directories.output: release`). The package step reads no `PI_APP_*` variable.

The patch-fix scenarios read TAP output instead of trusting the exit code alone. See "How the scenario commands read the results" above (review fix round 2).

## Timing

- `package:dir`: about 2 min 10 s.
- `verify:packaged-runtime-deps` after packaging: about 10 s.
- Packaged smoke test plus packaged Claude bridge test after packaging: about 10 s.
- The two packaged-app scenario commands package first, so each takes about 2.5 min.
- The keychain and NSIS scenario commands take about 0.2-0.4 s each.
- The release helper scenario command takes about 0.5-1.5 s (29 tests).
