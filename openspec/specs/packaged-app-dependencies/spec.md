# packaged-app-dependencies Specification

## Purpose

Defines what the packaged desktop app must carry: every production dependency at the version its parent package requires, so the app runs with the same code as a development install.

## Requirements

### Requirement: Packaging keeps every required dependency version

The system SHALL put every production dependency of the desktop app into the packaged app, including versions that sit in a nested `node_modules` folder of the hoisted pnpm install. In the packaged app, each package SHALL resolve each of its dependencies to a version that satisfies the range it declares. The packaged app SHALL hold the exact pi version that `pnpm-lock.yaml` gives for the desktop app.

#### Scenario: A freshly packaged macOS app passes the dependency check

- **WHEN** the macOS app is packaged from this repository with `package:dir`
- **THEN** electron-builder logs no "dependency not found on disk" warning
- **AND** `verify:packaged-runtime-deps` finds no version mismatch and exits 0
- **Verified by:** `out=$(pnpm --filter @pi-gui/desktop run package:dir 2>&1) && ! printf '%s\n' "$out" | grep "dependency not found on disk" && PI_APP_TEST_RELEASE_DIR=release PI_APP_PACKAGE_PLATFORM=darwin pnpm --filter @pi-gui/desktop run verify:packaged-runtime-deps`

#### Scenario: The dependency check rejects a pi version other than the locked one

- **WHEN** the dependency check runs on a macOS app that holds pi 98.7.5, and the lockfile gives pi 98.7.6 for the desktop app
- **THEN** the check exits non-zero and its error names both versions: 98.7.5 as packaged and 98.7.6 as expected
- **Verified by:** `out=$(node --test --test-reporter=tap apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs) && printf '%s\n' "$out" | grep -Ex "ok [0-9]+ - the packaged app check rejects a pi version other than the locked one" > /dev/null`

### Requirement: Packaging keeps the fixes of the removed app-builder-lib patch

The `app-builder-lib` that electron-builder loads SHALL carry the two fixes of the deleted local patch `patches/app-builder-lib@26.8.1.patch`. On macOS, it SHALL set the key partition list of its temporary signing keychain with that keychain's own password, not the certificate's password. In the Windows NSIS installer, the per-user install SHALL keep the known-folder path it reads into `$0`, and SHALL copy that path with a bounded copy.

#### Scenario: The macOS signing keychain is unlocked with its own password

- **WHEN** electron-builder's `createKeychain` runs with a certificate file and a certificate password, and every `security` call is recorded instead of run
- **THEN** `security create-keychain` and `security set-key-partition-list` are each called once, and each passes its password flag (`-p`, `-k`) exactly once, followed by a non-empty value that is not a flag
- **AND** the `-k` value equals the `-p` value, and `set-key-partition-list` targets the keychain file that `create-keychain` made
- **AND** the test runner reports the test as passed, not skipped and not todo
- **Verified by:** `out=$(node --test --test-reporter=tap apps/desktop/scripts/electron-builder-keychain-fix.test.mjs) && printf '%s\n' "$out" | grep -Ex "ok [0-9]+ - electron-builder sets the key partition list with the signing keychain password" > /dev/null`

#### Scenario: The NSIS per-user install keeps the known folder path

- **WHEN** the test reads `templates/nsis/multiUser.nsh` in the `app-builder-lib` that electron-builder loads, and keeps only its active instructions, the way makensis 3.04 reads them: lines end at CR, LF, CR LF or LF CR, a line that ends with a backslash continues on the next line (also inside a comment), and `;`, `#` and `/* */` comments are removed
- **THEN** the active instructions of the per-user install block equal those of app-builder-lib 26.18.1: they copy the known folder path into `$0` with `KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})`, free the shell's string with `OLE32::CoTaskMemFree(p r2)`, and use no `System::Store` and no fixed-size `&w${NSIS_MAX_STRLEN}` read
- **AND** the test runner reports the test as passed, not skipped and not todo
- **Verified by:** `out=$(node --test --test-reporter=tap apps/desktop/scripts/electron-builder-nsis-fix.test.mjs) && printf '%s\n' "$out" | grep -Ex "ok [0-9]+ - the nsis per-user install keeps the known folder path" > /dev/null`

#### Scenario: The release helper tests run both patch-fix tests

- **WHEN** `pnpm test:release-helpers` runs at the root of the repository with TAP output
- **THEN** the output reports "electron-builder sets the key partition list with the signing keychain password" and "the nsis per-user install keeps the known folder path" as passed, not skipped and not todo
- **AND** no test in the output fails, and the command exits 0
- **Verified by:** `out=$(NODE_OPTIONS=--test-reporter=tap pnpm test:release-helpers) && printf '%s\n' "$out" | grep -Ex "ok [0-9]+ - electron-builder sets the key partition list with the signing keychain password" > /dev/null && printf '%s\n' "$out" | grep -Ex "ok [0-9]+ - the nsis per-user install keeps the known folder path" > /dev/null && ! printf '%s\n' "$out" | grep -E "^ *not ok " > /dev/null`

### Requirement: The packaged app still starts after the packaging change

The packaged macOS app SHALL start, open a thread through the real UI, and load the bundled Claude bridge.

#### Scenario: The packaged app starts a thread and loads the Claude bridge

- **WHEN** the macOS app is packaged with `package:dir` and the packaged smoke test and the packaged Claude bridge test run against it
- **THEN** the app starts a thread through the real UI
- **AND** the app carries the pinned Claude bridge and lists `claude-bridge` models
- **Verified by:** `pnpm --filter @pi-gui/desktop run package:dir && PI_APP_TEST_RELEASE_DIR=release PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/production/packaged-smoke.spec.ts apps/desktop/tests/production/packaged-claude-bridge.spec.ts`
