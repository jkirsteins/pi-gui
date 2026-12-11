# Spec Delta

## Purpose

Defines what the packaged desktop app must carry: every production dependency at the version its parent package requires, so the app runs with the same code as a development install.

## ADDED Requirements

### Requirement: Packaging keeps every required dependency version

The system SHALL put every production dependency of the desktop app into the packaged app, including versions that sit in a nested `node_modules` folder of the hoisted pnpm install. In the packaged app, each package SHALL resolve each of its dependencies to a version that satisfies the range it declares.

#### Scenario: A freshly packaged macOS app passes the dependency check

- **WHEN** the macOS app is packaged from this repository with `package:dir`
- **THEN** electron-builder logs no "dependency not found on disk" warning
- **AND** `verify:packaged-runtime-deps` finds no version mismatch and exits 0
- **Verified by:** `pnpm --filter @pi-gui/desktop run package:dir > /tmp/pi-gui-package-dir.log 2>&1 && ! grep -q "dependency not found on disk" /tmp/pi-gui-package-dir.log && PI_APP_TEST_RELEASE_DIR=release PI_APP_PACKAGE_PLATFORM=darwin pnpm --filter @pi-gui/desktop run verify:packaged-runtime-deps`

### Requirement: Packaging keeps the fixes of the removed app-builder-lib patch

The `app-builder-lib` that electron-builder loads SHALL carry the two fixes of the deleted local patch `patches/app-builder-lib@26.8.1.patch`. On macOS, it SHALL set the key partition list of its temporary signing keychain with that keychain's own password, not the certificate's password. In the Windows NSIS installer, the per-user install SHALL keep the known-folder path it reads into `$0`, and SHALL copy that path with a bounded copy.

#### Scenario: The macOS signing keychain is unlocked with its own password

- **WHEN** electron-builder's `createKeychain` runs with a certificate file and a certificate password, and every `security` call is recorded instead of run
- **THEN** the `-k` argument of `security set-key-partition-list` equals the `-p` argument of `security create-keychain`
- **Verified by:** `node --test apps/desktop/scripts/electron-builder-keychain-fix.test.mjs`

#### Scenario: The NSIS per-user install keeps the known folder path

- **WHEN** the test reads the per-user install block of `templates/nsis/multiUser.nsh` in the `app-builder-lib` that electron-builder loads
- **THEN** the block does not use `System::Store` and does not read a fixed-size `&w${NSIS_MAX_STRLEN}` buffer
- **AND** it copies the path into `$0` with `KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})` and frees the shell's string with `OLE32::CoTaskMemFree(p r2)`
- **Verified by:** `node --test apps/desktop/scripts/electron-builder-nsis-fix.test.mjs`

#### Scenario: The release helper tests run both patch-fix tests

- **WHEN** `pnpm test:release-helpers` runs at the root of the repository
- **THEN** its script in the root `package.json` names both `apps/desktop/scripts/electron-builder-keychain-fix.test.mjs` and `apps/desktop/scripts/electron-builder-nsis-fix.test.mjs`
- **AND** every test it runs passes
- **Verified by:** `node -e 'const s=require("./package.json").scripts["test:release-helpers"].split(/\s+/); for (const f of ["apps/desktop/scripts/electron-builder-keychain-fix.test.mjs", "apps/desktop/scripts/electron-builder-nsis-fix.test.mjs"]) if (!s.includes(f)) { console.error("test:release-helpers does not run " + f); process.exit(1); }' && pnpm test:release-helpers`

### Requirement: The packaged app still starts after the packaging change

The packaged macOS app SHALL start, open a thread through the real UI, and load the bundled Claude bridge.

#### Scenario: The packaged app starts a thread and loads the Claude bridge

- **WHEN** the macOS app is packaged with `package:dir` and the packaged smoke test and the packaged Claude bridge test run against it
- **THEN** the app starts a thread through the real UI
- **AND** the app carries the pinned Claude bridge and lists `claude-bridge` models
- **Verified by:** `pnpm --filter @pi-gui/desktop run package:dir && PI_APP_TEST_RELEASE_DIR=release PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/production/packaged-smoke.spec.ts apps/desktop/tests/production/packaged-claude-bridge.spec.ts`
