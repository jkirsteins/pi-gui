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

## Review fix round 1

The design, the evidence and the exact diffs are in `design.md`, section "Review fix round 1". Apply the diffs as written. Each diff block applies with `git apply` once you add the two header lines `--- a/<file>` and `+++ b/<file>` above it. This was checked, and the result is byte-identical to the tested files. Do not start these tasks until the lead confirms that the user re-approved the changed scenarios.

- [x] R1.1 Apply the `scripts/check-electron-install.mjs` diff from `design.md` "Review fix round 1 / Code changes". It adds the empty-`path.txt` failure and splits the probe into a `could not start` branch and a version-mismatch branch. When `ELECTRON_SKIP_BINARY_DOWNLOAD` is set, `fail()` also prints the skip line. Verify:
  - `node scripts/check-electron-install.mjs /tmp/pi-pr80-review.gOGNYp/empty-path` exits 1 and prints `... path.txt is empty, so Electron's install step did not finish.` and the `To repair:` line.
  - `node scripts/check-electron-install.mjs /tmp/pi-pr80-review.gOGNYp/wrong-version` exits 1 and prints `starts but reports Electron "37.10.3", while the electron package is 37.10.2`.
  - `ELECTRON_SKIP_BINARY_DOWNLOAD=1 node scripts/check-electron-install.mjs /tmp/pi-pr80-review.gOGNYp/no-path` exits 1 and prints the skip line.
  - If `/tmp/pi-pr80-review.gOGNYp` is gone, skip these three commands. R1.3 covers the same cases.
- [x] R1.2 Apply the `scripts/electron-install.test.mjs` diff from the same section. It adds `skipNote`, `electronPackageCopy()` and `runCheck()`. It adds the skip, empty-`path.txt` and version-mismatch cases to "an incomplete Electron fails the install check and names the cause". It makes "desktop tests stop before any test runs when Electron is incomplete" read Playwright's JSON report. Verify: `node --test scripts/electron-install.test.mjs` passes 4 of 4.
- [x] R1.3 Prove each new assertion catches its bug, and undo each change after its run:
  - In `apps/desktop/tests/helpers/electron-app.ts`, import `test as pwTest` from `@playwright/test`. Wrap the `if (electronCheck.status !== 0) { throw ... }` block in `pwTest.beforeAll(() => { ... })`. "desktop tests stop before any test runs when Electron is incomplete" fails.
  - In `scripts/check-electron-install.mjs`, replace `if (readFileSync(pathFile, "utf8").trim() === "") {` with `if (false) {`. "an incomplete Electron fails the install check and names the cause" fails.
  - Replace `if (probe.error || probe.status !== 0) {` with `if (probe.error || probe.status !== 0 || probe.stdout !== version) {`. The same test fails.
  - Replace `if (electronDir && process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {` with `if (false) {`. The same test fails.
- [x] R1.4 Run the four scenario "Verified by" commands from `specs/electron-install/spec.md`, then `pnpm format:check`, `pnpm lint` and `pnpm test:guards`. Each exits 0. Commit the `openspec/` edits of this round with the fix, then push.

## Review fix round 2

The design, the evidence and the exact diffs are in `design.md`, section "Review fix round 2". Each diff block applies with `git apply` once you add the two header lines `--- a/<file>` and `+++ b/<file>` above it. No scenario changes, so these tasks need no new approval.

- [x] R2.1 Apply the `scripts/check-electron-install.mjs` diff: in `fail()`, change `if (electronDir && process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {` to `if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {`. R2.2's test verifies it.
- [x] R2.2 Apply the `scripts/electron-install.test.mjs` diff. It adds the no-package case after the skip-flag case in "an incomplete Electron fails the install check and names the cause". Verify: `node --test scripts/electron-install.test.mjs` passes 4 of 4.
- [x] R2.3 Mutant: put `electronDir && ` back into the condition from R2.1. "an incomplete Electron fails the install check and names the cause" fails on the no-package assertion. Undo the mutant, and check that the test passes again.
- [x] R2.4 Run the four scenario "Verified by" commands from `specs/electron-install/spec.md`, then `pnpm format:check`, `pnpm lint` and `pnpm test:guards`. Each exits 0. Commit the `openspec/` edits of this round with the fix, then push.
