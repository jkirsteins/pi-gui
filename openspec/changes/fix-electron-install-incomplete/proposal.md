# Proposal

## Why

On Node 26.1 and later, `pnpm install` leaves Electron half unpacked and still exits 0 (backlog TASK-310). The app cannot start, so every desktop e2e test fails in that checkout, and nothing says why.

The cause is in Electron 37's install step. It unzips with `extract-zip` 2.0.1, which uses `yauzl` 2.10.0 and `fd-slicer` 1.1.0. Node 26.1 made `pause()` and `resume()` do nothing on a destroyed stream (nodejs/node#62557). `fd-slicer` marks its stream destroyed while data is still buffered, so the unzip stops in the middle of `electron.icns`. Node then exits with code 0 and `path.txt` is never written. pnpm saves this broken result in its side-effects cache, and every later install on Node 26 reuses it without running Electron's install step again.

## What Changes

- Add the pnpm override `extract-zip>yauzl: 3.4.0` in `pnpm-workspace.yaml` and update `pnpm-lock.yaml`. yauzl 3.3.1 and later do not use `fd-slicer` and unzip fully on Node 26. The override also changes Electron's pnpm cache key, so the broken cache entry on this machine is no longer used.
- Add `scripts/check-electron-install.mjs`. It fails with exit code 1 and names the cause when `path.txt` is missing or empty, when the Electron binary cannot start, or when the binary reports a different version than the electron package. It also says how to repair the install. When `ELECTRON_SKIP_BINARY_DOWNLOAD` is set, it says to unset that variable first, because Electron's install step skips the download while it is set.
- Run that check as the root `postinstall` script, so `pnpm install` fails loudly on an incomplete Electron.
- Run that check when `apps/desktop/tests/helpers/electron-app.ts` loads, so desktop tests stop before any test runs on an incomplete Electron.
- The user's Node version stays as it is. There is no engines pin, no `engine-strict` and no `.nvmrc`.

## Capabilities

### New Capabilities

- `electron-install`: installing the repository's dependencies gives an Electron that starts, or fails loudly and names the cause. Desktop tests refuse to run on an incomplete Electron.

### Modified Capabilities

None.

## Impact

- `pnpm-workspace.yaml`, `pnpm-lock.yaml`: new override. In the lockfile, `yauzl` 2.10.0 becomes 3.4.0, and `fd-slicer` and `buffer-crc32` drop out. `extract-zip` is used by `electron` and by `@remotion/renderer` in `video`, and both get the new `yauzl`.
- `package.json`: new root `postinstall` script. The new test file is added to `test:guards`.
- `scripts/check-electron-install.mjs`, `scripts/electron-install.test.mjs`: new.
- `apps/desktop/tests/helpers/electron-app.ts`: runs the check once per Playwright worker, which takes about 100 to 400 ms.
- Every `pnpm install` at the root, in CI too, now starts the Electron binary once with `ELECTRON_RUN_AS_NODE=1`.
- Out of scope: upgrading Electron, patching `fd-slicer`, `devEngines.runtime`, removing the bad entry from this machine's pnpm store, and repairing existing broken worktrees.
