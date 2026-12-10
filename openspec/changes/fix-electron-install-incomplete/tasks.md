# Tasks

The reference code for tasks 2 to 4 is in `design.md`, under "Reference code". It was tested in the spike. Use it as written. The same files are in `/tmp/task-310-repo/scripts/` while that folder exists.

Do not run `pnpm store prune`. Do not edit `~/Library/pnpm/store` or `~/Library/Caches/electron`. Do not touch other worktrees.

## 1. Unzip fix

- [x] 1.1 Add this block at the end of `pnpm-workspace.yaml`:

  ```yaml
  overrides:
    extract-zip>yauzl: 3.4.0
  ```

  Then run `pnpm install` at the repository root. Verify:
  - `git diff pnpm-lock.yaml` shows the `overrides` block, `yauzl` 2.10.0 replaced by 3.4.0 under `extract-zip@2.0.1`, and the removal of `fd-slicer@1.1.0` and `buffer-crc32@0.2.13`. One extra `deprecated:` line for `glob@13.0.6` may also appear, and it can stay.
  - `node_modules/yauzl/package.json` has version `3.4.0`.
  - `node_modules/electron/path.txt` exists, and `node_modules/electron/dist/Electron.app/Contents/Frameworks` exists.

## 2. Install check

- [x] 2.1 Create `scripts/check-electron-install.mjs` from the reference code. Verify: `node scripts/check-electron-install.mjs` exits 0 and prints `Electron 37.10.3 is installed and starts: <path>`.
- [x] 2.2 In the root `package.json`, add the script `"postinstall": "node scripts/check-electron-install.mjs"` as the first entry of `scripts`. Verify: `pnpm install` ends with a `. postinstall: Electron 37.10.3 is installed and starts` line and exits 0.

## 3. Desktop test hook

- [x] 3.1 In `apps/desktop/tests/helpers/electron-app.ts`, apply the hook from the reference code: import `spawnSync`, run `scripts/check-electron-install.mjs` with `process.execPath`, and throw its trimmed error output when its exit status is not 0. Place it directly before `const electronExecutablePath = require("electron") as string;`. Verify: `node --test --test-name-pattern "desktop tests use one public Electron helper entrypoint|the public Electron helper loads" scripts/test-entrypoints.test.mjs` still passes.

## 4. Tests

- [x] 4.1 Create `scripts/electron-install.test.mjs` from the reference code. Add `scripts/electron-install.test.mjs` to the end of the `test:guards` file list in the root `package.json`. Verify: `node --test scripts/electron-install.test.mjs` passes 4 of 4.
- [x] 4.2 Prove each test fails when its behaviour is broken, then undo each change:
  - Put the old `yauzl` under `extract-zip` with this command at the repository root. The test "extract-zip writes every byte when destroyed streams ignore pause and resume" fails. Then run `rm -rf node_modules/extract-zip/node_modules` and check that the test passes again.

    ```sh
    (mkdir -p node_modules/extract-zip/node_modules && cd node_modules/extract-zip/node_modules && for p in yauzl@2.10.0 fd-slicer@1.1.0 buffer-crc32@0.2.13; do n=${p%@*}; mkdir $n && tar xzf "$(npm pack "$p" --silent)" -C $n --strip-components=1 && rm -f ./*.tgz; done)
    ```

  - Remove the root `postinstall` script. "the install check passes on a complete Electron" fails.
  - Make the binary probe in `scripts/check-electron-install.mjs` never fail. "an incomplete Electron fails the install check and names the cause" fails.
  - Change `To repair:` to `To fix:` in `scripts/check-electron-install.mjs`. "an incomplete Electron fails the install check and names the cause" fails.
  - Remove the throw in `electron-app.ts`. "desktop tests stop before any test runs when Electron is incomplete" fails.
- [x] 4.3 Run each scenario's "Verified by" command from `specs/electron-install/spec.md`. Each exits 0.

## 5. Repository checks

- [x] 5.1 Run `pnpm format:check`, `pnpm lint` and `pnpm test:guards`. Each exits 0.
- [ ] 5.2 After the first push, confirm that the CI job `check` (Linux, runs the new tests) and the Windows job (runs the root `postinstall`) pass. Linux was measured in a container during design. Windows was not. If either job fails in the new check or tests, report it to the lead with the CI log lines. Do not loosen the tests.

  Not confirmed: jkirsteins/pi-gui is a fork where GitHub Actions has never run (0 workflows, 0 runs), so PR #80 has no checks. Linux was measured in design (Docker node:22-bookworm). Windows is not verified. Left unticked.
