# ui-app-name Specification

## Purpose

Keeps the app name out of text that the desktop app and the phone app show to users, and guards it with a script that runs in the baseline checks.

## Requirements

### Requirement: User-visible text does not name the app

Text that the desktop app or the phone app shows a user SHALL NOT contain "pi-gui". Sentences SHALL say "the app", "this app" or "the desktop app", or drop the name. Electron dialog and notification titles SHALL NOT hold a literal app name. The relay's generic phone push SHALL have no title. Names that users do not see stay as they are.

#### Scenario: The sources pass the guard

- **WHEN** the guard script runs on the repository
- **THEN** it reports no user-visible string with "pi-gui" and exits 0
- **Verified by:** `node scripts/check-ui-app-name.mjs`

#### Scenario: The hosted relay runs the current bundle

- **WHEN** the relay's deploy test builds the current bundle with `wrangler deploy --dry-run` and reads `## Deployed run` in `apps/relay/README.md`
- **THEN** the last recorded SHA-256 is the current bundle's, and a live smoke run of `wss://pi-relay.kirsteins.me` that ends with `RELAY_SMOKE_OK` is recorded after it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"`

#### Scenario: Desktop messages and labels use the neutral wording

- **WHEN** the desktop unit tests check the built-in group labels, the startup recovery copy, the worktree removal error, the quitting error and the cut-off questions notice
- **THEN** `extensionGroupLabel` of a built-in extension returns "Built-in tools" and `skillGroupLabel` of a built-in skill returns "Built-in skills"
- **AND** each message has the new wording from `design.md` and contains no "pi-gui"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/extension-display.spec.ts apps/desktop/tests/unit/renderer-error-boundary.spec.ts apps/desktop/tests/unit/worktree-manager.spec.ts apps/desktop/tests/unit/script-run-owner.spec.ts apps/desktop/tests/unit/cut-off-questions.spec.ts`

### Requirement: A guard blocks the app name in user-visible text

The script `scripts/check-ui-app-name.mjs` SHALL scan the user-visible text sources named in `design.md`. It SHALL fail with the file and line of each string that contains "pi-gui", except the small allowlist in `design.md` Decision 3. It SHALL run in `pnpm check:architecture`, and its tests SHALL run in `pnpm test:guards`.

#### Scenario: An added user-visible string fails the guard

- **WHEN** the guard runs, once per source kind, on a temporary fixture repository that has one string with "pi-gui" in that kind: the English catalog, the Chinese catalog, renderer JSX text, a desktop contract, an Electron dialog title, a template literal, a thrown error in a package, the relay source, a Swift literal, a Rust literal, `Info.plist` or `project.yml`
- **THEN** for each source kind it reports exactly one failure, and the failure names the fixture file and line
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-ui-app-name.test.mjs "rejects the app name in every user-visible source kind"`

#### Scenario: Names that users do not see pass the guard

- **WHEN** the guard runs on a temporary fixture repository whose files have only allowlisted forms: `"pi-gui:locale"`, `"pi-gui.last-theme"`, `"pi-gui-lifecycle"`, `"pi-gui-"`, `".pi-gui"`, an `@pi-gui/` import, `"refs/pi-gui/snapshots/"`, `console.warn("[pi-gui] x")`, a comment, `kind: "pi-gui"`, `type T = { kind: "pi-gui" }`, `x.kind === "pi-gui"`, `serviceName: "pi-gui MCP hub"`, `PI_GUI_LEASE_SURFACE = "pi-gui"`, a model-only file with "pi-gui thread", the Swift `"pi-gui-notice-v1"` and a Swift or Rust comment line
- **THEN** it reports no failure
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-ui-app-name.test.mjs "accepts names that users do not see"`

#### Scenario: The guard runs in the baseline checks

- **WHEN** the test reads the root `package.json` and `docs/ci-baseline.md`
- **THEN** `check:architecture` runs `node scripts/check-ui-app-name.mjs`, `test:guards` runs `scripts/check-ui-app-name.test.mjs`, and `docs/ci-baseline.md` names `scripts/check-ui-app-name.mjs`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-ui-app-name.test.mjs "is wired into the baseline checks"`
