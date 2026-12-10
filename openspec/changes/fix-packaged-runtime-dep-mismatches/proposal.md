# Proposal

## Why

The macOS dependency check for the packaged app fails. `pnpm --filter @pi-gui/desktop run verify:packaged-runtime-deps` reports 5 packages whose packaged version does not match what their parent requires. The bug is old: the previous day's bundle fails the same way. The packaged app then runs with older versions of `cross-spawn`, `minimatch` and three AWS SDK packages than pi 1.8.0 and the Bedrock client ask for.

The cause is a bug in electron-builder 26.8.1. Its pnpm collector cannot find a package version that sits in a nested `node_modules` folder of a hoisted pnpm install. It logs "dependency not found on disk" and leaves that version out of the app. electron-builder 26.18.1 fixes this collector. The repository already works around the same bug by hand in four places.

## What Changes

- Upgrade `electron-builder` in `apps/desktop/package.json` from 26.8.1 to 26.18.1. This also brings `app-builder-lib` 26.18.1, whose pnpm collector finds nested versions.
- Remove the local patch `patches/app-builder-lib@26.8.1.patch` and its entry in `pnpm-workspace.yaml`. Both fixes in that patch (the macOS keychain password and the Windows NSIS per-user folder) are part of `app-builder-lib` 26.18.1.
- Remove the four hand-written `files` copy entries in `apps/desktop/electron-builder.yml` that put dropped nested folders back (`proper-lockfile`'s `retry`, the MCP SDK's `node_modules`, `ajv-formats`'s `node_modules`, and a nested `@aws-sdk/token-providers`). The fixed collector packages the same packages by itself.
- Update `pnpm-lock.yaml`. The set of production packages of the desktop app does not change.
- The check script `apps/desktop/scripts/assert-packaged-runtime-deps.mjs` does not change.

## Capabilities

### New Capabilities

- `packaged-app-dependencies`: the packaged desktop app carries every production dependency at the version its parent requires, and still starts.

### Modified Capabilities

None.

## Impact

- Files: `apps/desktop/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `apps/desktop/electron-builder.yml`, and the deleted `patches/app-builder-lib@26.8.1.patch`.
- Build tooling only. No app source code changes.
- The fix is in shared packaging code, so it also applies to the Linux and Windows packages and to their variants of the check. Linux and Windows dir builds made on this Mac fail their checks before the fix and pass after it.
- Out of scope: notarization, the old bundle in `/private/tmp`, and running the Linux and Windows checks as acceptance tests.
