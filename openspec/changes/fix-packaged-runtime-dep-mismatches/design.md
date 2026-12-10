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

| Mismatch | Required version on disk | Top-level version that wins in the app |
| --- | --- | --- |
| `cross-spawn` for `pi-coding-agent` and `pi-mcp` | 7.1.2 in `node_modules/@earendil-works/pi-coding-agent/node_modules/` and `.../pi-mcp/node_modules/` | 7.0.6, the desktop app's own direct dependency |
| `minimatch` for `pi-coding-agent` | 11.0.9 in `node_modules/@earendil-works/pi-coding-agent/node_modules/` | 11.0.3, the desktop app's own direct dependency (`apps/desktop/node_modules/minimatch`) |
| `@aws-sdk/credential-provider-node` for `client-bedrock-runtime` | 3.972.83 in `node_modules/@aws-sdk/client-bedrock-runtime/node_modules/` | 3.972.61, the desktop app's direct dependency `^3.972.42` (`apps/desktop/node_modules/`) |
| `@aws-sdk/token-providers` for `credential-provider-sso` 3.973.15 | 3.1129.0 in `node_modules/@aws-sdk/credential-provider-sso/node_modules/` | 3.1127.0, pinned exactly by both the desktop app and `client-bedrock-runtime` |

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

| Spike | Change | Result |
| --- | --- | --- |
| 0 | None (this worktree, f5db7c72) | Check fails with the 5 mismatches above. Packaging logs 19 "not found on disk" versions. |
| 1 | `electron-builder` 26.18.1, patch removed, `pnpm install` | Packaging 2 min 5 s, no "not found on disk" warning. Check exits 0 in 11 s. Packaged smoke test passes. The desktop app's production package set (`pnpm list --prod`) is the same 450 `name@version` entries as before. |
| 2 | Spike 1 plus the four `files` copies removed | Check exits 0. The packaged tree equals spike 1 except README and test files and the empty folder `client-bedrock-runtime/node_modules/@aws-sdk/credential-provider-sso/`. In the app, the MCP SDK and `ajv-formats` resolve `ajv` 8.18.0, `proper-lockfile` resolves `retry` 0.12.0, `credential-provider-sso` resolves `token-providers` 3.1129.0 and `client-bedrock-runtime` resolves 3.1127.0. Packaged smoke, packaged Claude bridge and packaged MCP status tests pass (3 + 1 tests). `pnpm verify:release-config` passes. |
| 3 | Linux dir build on this Mac (`--linux --dir --config.npmRebuild=false`) | Unchanged clone: the Linux check fails with the same 5 mismatches. Spike 2: the Linux check exits 0. |
| 4 | Windows x64 dir build on this Mac: `node scripts/package-windows.mjs --win --dir --x64 --publish never --config.npmRebuild=false` in `apps/desktop`, then `pnpm run verify:packaged-runtime-deps:windows` | Unchanged clone: packaging (34 s) logs the same 19 "not found on disk" versions, and the Windows check fails in 10 s with the same 5 mismatches. Spike 2: packaging (34 s) logs no such warning, and the Windows check exits 0 in 10 s ("Verified packaged runtime dependencies in .../release/win-unpacked/resources/app.asar"). |

Only signed native binaries differ in content between spike 0 and spike 1, because each build signs them again.

## Linux and Windows

The fix is shared. electron-builder picks the pnpm collector by package manager, not by platform, and `electron-builder.yml` is shared. Spikes 3 and 4 show that the Linux and Windows checks both fail before the fix with the same 5 mismatches, and both pass after it.

Both builds ran on this Mac with `--config.npmRebuild=false`, so native modules such as `node-pty` were not rebuilt for the target platform. The repository's own `package:win` script uses the same flag. The dependency check only needs the JavaScript dependency tree and the presence of a `.node` file, so this does not affect the result. The packaged Linux and Windows apps were not started. Neither check is an acceptance test of this change. The CI jobs `desktop-package-linux` and the Windows job run them, but this fork has no CI runs on record.

## Risks and notes

- `electron-builder-squirrel-windows` stays at 26.8.1. pnpm installs it as a peer of `app-builder-lib`, and it keeps its own unpatched `app-builder-lib` 26.8.1 in `node_modules/electron-builder-squirrel-windows/node_modules/`. The app does not use the Squirrel target (Windows targets are NSIS and portable), so this is harmless. A broad `pnpm update` did not move it and changed other dev packages, so the change leaves it.
- The lockfile diff only touches build tools (electron-builder, its libraries and their dependencies). Spike 1 confirmed the production package set does not change.
- macOS notarization is skipped locally before and after ("`notarize` options were unable to be generated"), because there are no credentials. The release signing path is not exercised here. It is out of scope.
- Environment: after `pnpm install` in this worktree, `node_modules/electron/dist/` exists but `node_modules/electron/path.txt` does not. `node node_modules/electron/install.js` exits 0 without writing it under Node 26.4.0. The Playwright tests then fail with "Electron failed to install correctly". Writing the file by hand fixes it (task 1.1). This is a local setup step, not a repository change.
- node-gyp warns that the worktree path has a space. The warning appears before and after the change, and `node-pty` still builds.

## Timing

- `package:dir`: about 2 min 10 s.
- `verify:packaged-runtime-deps` after packaging: about 10 s.
- Packaged smoke test plus packaged Claude bridge test after packaging: about 10 s.
- Each scenario command packages first, so each takes about 2.5 min.
