## 1. Tests first

- [x] 1.1 Add the `test:core:quiet-notifications` script to `apps/desktop/package.json`, following the existing `test:core:*` scripts, and verify `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --list` lists the tests
- [x] 1.2 Write `apps/desktop/tests/core/quiet-notifications.spec.ts` with one test per core scenario in `specs/desktop-notifications/spec.md`, named exactly as each scenario's `--grep` string. Reuse the real-plugin setup from `apps/desktop/tests/core/archive-finished-task.spec.ts` (seeded `.pi/task/state.json`, scripted provider, `runOrchestrationRuntimeTool`) and the notification log, `emitAttentionRequest` and visibility helpers from `apps/desktop/tests/core/notifications.spec.ts`. Verify each test fails on the current code for the expected reason
- [x] 1.3 Write `plugins/lifecycle/test/notifications.test.ts` with the "notification decision covers every role and stage" test and `apps/desktop/tests/unit/notification-preferences.spec.ts` with "old saved preferences still load"; verify both fail before the code exists

## 2. Host

- [x] 2.1 Remove the `runCompleted` notification and its dedupe set from `apps/desktop/electron/platform/notification-manager.ts`; add a per-session mute and a `notify(sessionRef, body)` entry point gated by `attentionNeeded` and the actively-viewed check; verify "a finished run in a background thread without a role sends nothing", "a failed run without a role notifies" and "a dialog without a role notifies"
- [x] 2.2 Listen for `pi-gui:notifications-muted` and `pi-gui:notify` on the extension event bus in a session-scoped host extension, following the `archiveTaskEvent` route, and forward them to the notification manager
- [x] 2.3 Remove `backgroundCompletion` from the preferences contract, defaults, IPC validation, persistence (ignore the old key), the Settings section and i18n messages; update `apps/desktop/tests/unit/ipc-request-validation.spec.ts` and the toggle list in `apps/desktop/tests/core/notification-onboarding.spec.ts`; verify "settings show two notification toggles" and "old saved preferences still load"

## 3. Lifecycle plugin

- [x] 3.1 Add the pure decision in `plugins/lifecycle/src/notifications.ts`; verify `plugins/lifecycle/test/notifications.test.ts` passes
- [x] 3.2 Emit `pi-gui:notifications-muted` when a brief assigns a worker role and on `session_start` for a restored worker role; verify the four worker scenarios
- [x] 3.3 At the end of a lead's run in stage monitor, emit `pi-gui:notify` once and record `notified: "monitor"` in the task state; clear `notified` on every `set_stage` change and keep it in `readState`; verify the lead and monitor scenarios

## 4. Cleanup and integration

- [x] 4.1 Remove or rewrite the finished-run tests in `apps/desktop/tests/core/notifications.spec.ts` that expect "Agent finished responding"; leave the attention-indicator test (TASK-129) alone
- [x] 4.2 Run every scenario's "Verified by" command from `specs/desktop-notifications/spec.md`, then `pnpm check` and the plugin's `pnpm --dir plugins/lifecycle test`, and verify all exit 0

## 5. Rework: monitor relies on the merge card

- [ ] 5.1 Remove the lead's own monitor notification: the `pi-gui:notify` event (plugin and host), the notification body in the plugin's decision, the `notified` task-state field and its clearing in `set_stage`; the notification manager keeps only the per-session mute
- [ ] 5.2 Replace the three monitor tests with "a ready pull request notifies once through its merge card" (fake `gh` on PATH as in `apps/desktop/tests/core/merge-card.spec.ts`) and "a lead in monitor without a ready pull request sends nothing"; rename the plugin test to "notification decision covers every role"
- [ ] 5.3 Make every test title match its scenario's `--grep` string exactly, then run every Verified-by command from the spec verbatim, `pnpm check` and `pnpm --dir plugins/lifecycle test`, and verify all exit 0

## Workflow follow-up

- Archive the change as the last commit of the pull request once review has no open blocking findings.
