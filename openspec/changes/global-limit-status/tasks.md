## 1. Driver event

- [x] 1.1 Add `ProviderLimitState`, `ProviderLimitEvent` and the `providerLimit` member of `SessionDriverEvent` in `packages/session-driver/src/types.ts`, and export them.
- [x] 1.2 Write the test "provider responses are classified for limits" in `packages/pi-sdk-driver/test/session-usage.test.mts`, then add `classifyProviderResponse` to `packages/pi-sdk-driver/src/session-usage.ts`.
- [x] 1.3 Give `createPlanLimitsExtension` an `onProviderLimit` callback and a `workspace`, call it for every classified response, and emit the `providerLimit` driver event from `session-supervisor.ts` with `queueDriverEvents`.

## 2. Desktop status and texts

- [x] 2.1 Write `apps/desktop/tests/unit/limit-status-text.spec.ts` ("the status lines read plainly"), then add `apps/desktop/contracts/limit-status.ts` with `ProviderLimitStatus`, `LimitStatusLine`, `limitStatusLines` and `formatDuration`. Make `context-meter.tsx` import `formatDuration` from there.
- [x] 2.2 Add `providerLimits` (default `[]`) to `DesktopAppState`.
- [x] 2.3 Add `ProviderLimitTracker` in `apps/desktop/electron/conversation/provider-limits.ts`, wire it into the event switch in `app-store.ts`, publish `providerLimits`, arm the reset timers, and expose `isStoppedByLimit`.

## 3. Sidebar strip and colours

- [x] 3.1 Render the strip in `apps/desktop/src/features/threads/sidebar.tsx` above the paused-threads row, re-rendered every 30 seconds, and add the `.limit-status` rules to `apps/desktop/src/styles/sidebar.css`.
- [x] 3.2 Write `apps/desktop/tests/core/limit-status.spec.ts` with "entries update and clear on reset or on a served response", "extra usage shows one entry and one notification and clears on the plan" and "entry colours keep their contrast in every theme".

## 4. Notifications

- [x] 4.1 Add `notifyProviderLimit` to `NotificationManager`, call it from the tracker once per episode, and skip `runFailed` notifications when `isStoppedByLimit` is true.
- [x] 4.2 Add "several threads refused by one provider give one entry and one notification" to `apps/desktop/tests/core/limit-status.spec.ts`, with a project extension provider `plan-limit-test` that always answers 429 with a unified reset 3 hours ahead.
- [x] 4.3 Remove both `ctx.ui.notify` calls from `plugins/lifecycle/extensions/usage-warning.ts`. Update `plugins/lifecycle/test/usage-warning.test.ts`: rename the first test to "a response billed to extra usage shows a lasting warning and raises no notice", make it respond twice, and assert the warning is still shown and no notices were raised; delete the test "further extra-usage responses keep the warning without repeating the notice"; make "the warning clears when responses are counted against the plan again" assert no notices; keep "responses counted against the plan show no warning".
- [x] 4.4 Run `test:core:quiet-notifications` for the two unchanged desktop-notifications scenarios.

## 5. Phone

- [x] 5.1 Add `LimitTone`, `LimitLine` and the optional `limits` fields to `crates/pi-remote-protocol/src/envelope.rs`, document them in the crate README, and regenerate the generated types.
- [x] 5.2 Add `limits` to `PhoneProjection`, `diffProjection` and `snapshotMessage`/`changeMessage`, and the 60-second refresh timer to `PhoneView`. Add the test "limit lines are projected and kept current" to `apps/desktop/tests/unit/phone-view.spec.ts`.
- [x] 5.3 Add `limits` to the core `Mirror`, apply it from snapshots and changes, and pass it to `banner()`. Add `crates/pi-remote-core/tests/limits.rs` with `limit_lines_show_in_the_banner_while_online`.
- [x] 5.4 Change the BannerBar detail colour to `Theme.Palette.mutedStrong`, and add `apps/ios/scripts/banner-contrast.test.mjs` ("the banner detail is readable").
- [x] 5.5 Add "the simulator app shows a provider limit in its banner and clears it" to `apps/desktop/tests/production/ios-app.spec.ts`.

## 6. Close

- [ ] 6.1 Run every scenario's `Verified by` command and the baseline checks in `docs/ci-baseline.md`.
