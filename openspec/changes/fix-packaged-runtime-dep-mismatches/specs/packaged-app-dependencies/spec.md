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
- **Verified by:** `pnpm --filter @pi-gui/desktop run package:dir > /tmp/pi-gui-package-dir.log 2>&1 && ! grep -q "dependency not found on disk" /tmp/pi-gui-package-dir.log && pnpm --filter @pi-gui/desktop run verify:packaged-runtime-deps`

### Requirement: The packaged app still starts after the packaging change

The packaged macOS app SHALL start, open a thread through the real UI, and load the bundled Claude bridge.

#### Scenario: The packaged app starts a thread and loads the Claude bridge

- **WHEN** the macOS app is packaged with `package:dir` and the packaged smoke test and the packaged Claude bridge test run against it
- **THEN** the app starts a thread through the real UI
- **AND** the app carries the pinned Claude bridge and lists `claude-bridge` models
- **Verified by:** `pnpm --filter @pi-gui/desktop run package:dir && PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/production/packaged-smoke.spec.ts apps/desktop/tests/production/packaged-claude-bridge.spec.ts`
