## MODIFIED Requirements

### Requirement: Packaging keeps every required dependency version

The system SHALL put every production dependency of the desktop app into the packaged app, including versions that sit in a nested `node_modules` folder of the hoisted pnpm install. In the packaged app, each package SHALL resolve each of its dependencies to a version that satisfies the range it declares. The packaged app SHALL hold the exact pi version that `pnpm-lock.yaml` gives for the desktop app.

#### Scenario: A freshly packaged macOS app passes the dependency check

- **WHEN** the macOS app is packaged from this repository with `package:dir`
- **THEN** electron-builder logs no "dependency not found on disk" warning
- **AND** `verify:packaged-runtime-deps` finds no version mismatch and exits 0
- **Verified by:** `pnpm --filter @pi-gui/desktop run package:dir > /tmp/pi-gui-package-dir.log 2>&1 && ! grep -q "dependency not found on disk" /tmp/pi-gui-package-dir.log && PI_APP_TEST_RELEASE_DIR=release PI_APP_PACKAGE_PLATFORM=darwin pnpm --filter @pi-gui/desktop run verify:packaged-runtime-deps`

#### Scenario: The dependency check rejects a pi version other than the locked one

- **WHEN** the dependency check runs on a macOS app that holds pi 98.7.5, and the lockfile gives pi 98.7.6 for the desktop app
- **THEN** the check exits non-zero and its error names both versions: 98.7.5 as packaged and 98.7.6 as expected
- **Verified by:** `out=$(node --test --test-reporter=tap apps/desktop/scripts/assert-packaged-runtime-deps.test.mjs) && printf '%s\n' "$out" | grep -Ex "ok [0-9]+ - the packaged app check rejects a pi version other than the locked one" > /dev/null`
