# Packaged pi version check

## Why

The check on a packaged app expects pi 1.8.0. That number is written in `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`. The app moved to pi 1.12 on 2026-12-27, and nobody changed the number. So the check rejects good Mac packages, and it cannot show that a package holds the right pi version.

## What Changes

- The check reads the expected pi version from `pnpm-lock.yaml`. The lockfile holds the exact version that the desktop app depends on.
- The check still fails, and names both versions, when the packaged app holds another pi version.
- A later pi upgrade changes the lockfile, so it needs no edit to the check.
- A new test runs the check against a small stand-in app with a wrong pi version.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-app-dependencies`: the packaged app must hold the pi version that the lockfile gives for the desktop app.

## Impact

- `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`: the source of the expected version.
- `apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs`: new test.
- Root `package.json`: the new test joins `test:release-helpers`.
- No change to the app, the CI workflows, the client core, or the Linux and Windows code.
