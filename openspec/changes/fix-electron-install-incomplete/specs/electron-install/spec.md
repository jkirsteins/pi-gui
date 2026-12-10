# Spec Delta

## Purpose

Installing the repository's dependencies gives an Electron that starts, on every Node version the user runs. When Electron is still incomplete, the install and the desktop tests fail loudly and name the cause.

## ADDED Requirements

### Requirement: Electron's unzip step finishes under Node 26 stream rules

The `extract-zip` that Electron's install step uses SHALL write every byte of every zip entry, also when the running Node ignores `pause()` and `resume()` on destroyed streams, as Node 26.1 and later do.

#### Scenario: A large deflated entry is written in full

- **WHEN** the `extract-zip` that resolves from the installed `electron` package unzips a zip with one 4 MiB deflated entry, in a Node process where `Readable.prototype.pause` and `Readable.prototype.resume` return early on destroyed streams
- **THEN** the unzip promise resolves, and the written file is byte-identical to the original 4 MiB
- **Verified by:** `node --test --test-name-pattern "extract-zip writes every byte when destroyed streams ignore pause and resume" scripts/electron-install.test.mjs`

### Requirement: The install checks that Electron starts

The root `postinstall` script SHALL run `scripts/check-electron-install.mjs`. The check SHALL pass only when the electron package's `path.txt` exists and the Electron binary, started with `ELECTRON_RUN_AS_NODE=1`, prints the electron package's version. Otherwise it SHALL exit non-zero with a message that starts with `Electron check failed:`, names the cause and says how to repair the install.

#### Scenario: A complete Electron passes the check

- **WHEN** `pnpm run --silent postinstall` runs at the repository root with a complete Electron installed
- **THEN** it exits 0 and prints `Electron <version> is installed and starts`, where `<version>` is the electron package's version
- **Verified by:** `node --test --test-name-pattern "the install check passes on a complete Electron" scripts/electron-install.test.mjs`

#### Scenario: An incomplete Electron fails the check and names the cause

- **WHEN** the check runs on a copy of the electron package that has no `path.txt`
- **THEN** it exits 1, its error output says that `path.txt` is missing, and it contains `To repair: delete <package folder>/dist, then run "node install.js" in <package folder>.` for that copy's folder
- **WHEN** `pnpm run --silent postinstall` runs with `ELECTRON_OVERRIDE_DIST_PATH` set to a folder that holds only a copy of the Electron binary, without the files next to it
- **THEN** it exits non-zero, its error output says `Electron check failed: <binary path> could not start`, and it contains the same repair line for the installed electron package's folder
- **Verified by:** `node --test --test-name-pattern "an incomplete Electron fails the install check and names the cause" scripts/electron-install.test.mjs`

### Requirement: Desktop tests stop early on an incomplete Electron

Loading `apps/desktop/tests/helpers/electron-app.ts` SHALL run `scripts/check-electron-install.mjs` and SHALL throw the check's error message when the check fails. No test in that Playwright run starts.

#### Scenario: A Playwright run stops before its first test

- **WHEN** Playwright runs a spec that imports `apps/desktop/tests/helpers/electron-app.ts`, with `ELECTRON_OVERRIDE_DIST_PATH` set to a folder that holds only a copy of the Electron binary
- **THEN** Playwright exits non-zero, its output contains `<binary path> could not start`, and the spec's test body never runs
- **Verified by:** `node --test --test-name-pattern "desktop tests stop before any test runs when Electron is incomplete" scripts/electron-install.test.mjs`
