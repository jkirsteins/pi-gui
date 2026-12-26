## Why

The product will get a new name. The user wants the screens free of the old name "pi-gui" before that. Today the desktop app and the phone app show "pi-gui" in settings, dialogs, errors, recovery screens, labels and pairing text. Nothing stops a new string from adding it again.

## What Changes

- Every user-visible string in the desktop app and the phone app that names "pi-gui" gets neutral wording: "the app", "this app", "the desktop app", or no name. English and Chinese catalogs both change.
- The Customize page groups "pi-gui tools" and "pi-gui skills" become "Built-in tools" and "Built-in skills".
- Electron dialog and notification titles no longer hold the literal "pi-gui". The guard checks this.
- Phone texts change in three places: the pairing errors in `PairView.swift`, the camera usage text (`Info.plist` and `project.yml`), and the phone screen texts that the Rust core `crates/pi-remote-core` builds.
- Shared driver messages in `packages/pi-sdk-driver/src` and two strings in `apps/desktop/contracts` (the "From pi-gui" sender label and the scheduled task interview prompt) get the same neutral wording.
- The relay's generic phone push loses its "pi-gui" title and keeps only its body. (Why no new title: iOS already labels each notification with the app's display name.) The hosted relay is deployed and the deploy is recorded in `apps/relay/README.md`.
- Existing specs that quote the old text get MODIFIED deltas: renderer-crash-recovery, bundled-lifecycle, thread-message-rows, user-questions, remote-client-core, ios-app, epic-workflow, relay.
- A new guard script `scripts/check-ui-app-name.mjs` fails when a user-visible source string contains "pi-gui". It runs in `pnpm check:architecture`. Its fixture tests run in `pnpm test:guards`. A test checks this wiring.
- Tests that assert the old wording change to the new wording.

Not changing: the packaged app name, macOS menu bar and Dock name, appId, user data folder (TASK-102 owns them). Also not changing: code names, package names, storage keys, IPC and message types, custom types, built-in extension names, temp folder prefixes, console logs, utility process names, lag reports, and text only the model reads.

## Capabilities

### New Capabilities

- `ui-app-name`: user-visible text in the desktop and phone apps does not name the app, and a guard keeps it that way.

### Modified Capabilities

- `renderer-crash-recovery`, `bundled-lifecycle`, `thread-message-rows`, `user-questions`, `remote-client-core`, `ios-app`, `epic-workflow`, `relay`: only the quoted user-visible text changes.

## Impact

- Desktop renderer: `src/i18n/messages/en.ts`, `zh-CN.ts`, `app/desktop-recovery.tsx`, `styles/base.css`, `features/conversation/schema-skew-notice.tsx`, `features/extensions/extension-display.ts`, `features/scheduled-tasks/scheduled-tasks-view.tsx`, `features/threads/hooks/use-workspace-menu.tsx`.
- Electron main: `main.ts`, `platform/update-checker.ts`, `application/app-store.ts`, and about 15 other files with error or notice text (list in `design.md`).
- Packages: 5 files in `packages/pi-sdk-driver/src`.
- Desktop contracts: `thread-message.ts`, `scheduled-tasks.ts`.
- Phone: `apps/ios/Pi/Views/PairView.swift`, `apps/ios/Pi/Info.plist`, `apps/ios/project.yml`, `crates/pi-remote-core/src/{view,app,header}.rs`.
- Relay: `apps/relay/src/push.ts`, `apps/relay/README.md`, and a deploy of the hosted relay `pi-relay.kirsteins.me`.
- Scripts: new `scripts/check-ui-app-name.mjs` and its test, root `package.json`, `docs/ci-baseline.md`.
- Tests: desktop unit, core and production specs, a pi-sdk-driver test, Rust core tests, relay push tests, `PairingTests.swift`, `NoticeOpenerTests.swift`, `PushRoutingTests.swift`.
