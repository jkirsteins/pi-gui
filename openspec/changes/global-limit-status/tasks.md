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

- [x] 6.1 Run every scenario's `Verified by` command and the baseline checks in `docs/ci-baseline.md`.

## Review fix round 1

- [x] R1.1 (finding 1, rule 1: duplicate React key). In `apps/desktop/src/features/threads/limit-status-strip.tsx`, change the entry key from `line.title` to the line's index in the `limitStatusLines(...)` result (`.map((line, index) => <div key={index} ...>)`). The rows hold no state, so a position key is correct, and `anthropic` and `claude-bridge` both give the title "Claude limit reached". Regression test (no scenario change): add the test "providers that share a label keep one entry each" to `apps/desktop/tests/core/limit-status.spec.ts`. It injects `refused` events (no reset) for `anthropic` and `claude-bridge` on one thread, waits for 2 entries, then injects `refused` for `openai-codex`, and asserts exactly 3 `limit-status-entry` elements whose titles are, in order, "ChatGPT limit reached", "Claude limit reached", "Claude limit reached". It fails before the fix because the duplicate key leaves an orphan row (4 rows, the reviewer's repro).
- [x] R1.2 (findings 2 and 3, rule 2: wrong and racy failure suppression). Attach the refusal to the failed run in the driver, and stop asking the tracker at notification time.
  - `packages/session-driver/src/types.ts`: add `readonly limitProvider?: string;` to `RunFailedEvent`, with the doc comment "The provider whose refusal ended this run: the run's last provider response was refused."
  - `packages/pi-sdk-driver/src/session-supervisor.ts`: add `limitRefusedBy?: string` to `ManagedSessionRecord`. Move the body of the `onProviderLimit` callback into a new private method `recordProviderLimit(record: ManagedSessionRecord, sessionRef: SessionRef, report: ProviderLimitReport)` (use the report type the callback already gets). It first sets `record.limitRefusedBy = report.state === "refused" ? report.provider : undefined`, then queues the `providerLimit` event as today. The callback looks up the record and calls this method.
  - In `mapAgentEvent`, case `agent_settled`: read `const limitProvider = record.limitRefusedBy;` and set `record.limitRefusedBy = undefined;` before the early return for a cancelled or missing outcome, so every run end consumes it. On the failed branch, build the `runFailed` event with `...(limitProvider ? { limitProvider } : {})`. Do not set `limitProvider` on the other two `runFailed` sites (shell command failure and send failure); they are not provider responses.
  - `apps/desktop/electron/conversation/provider-limits.ts`: delete the `refused` set from `ProviderEntry`, every use of it, and `isStoppedByLimit`. `noteRunFailed` takes the `runFailed` event: when `event.limitProvider` is set and `this.entries.get(event.limitProvider)?.kind === "refused"`, add the session key to that entry's `stopped` set and publish if the set grew.
  - `apps/desktop/electron/application/app-store.ts`: delete `isStoppedByLimit`.
  - `apps/desktop/electron/platform/notification-manager.ts`: in `handleEvent`, replace the `this.store.isStoppedByLimit(event.sessionRef)` check with `event.limitProvider !== undefined`. The decision now travels with the event, so no await or timer can change it.
  - Driver regression test: new file `packages/pi-sdk-driver/test/limit-provider-tag.test.mts`, test "a failed run names the provider only when its last response was refused". Follow `cancelled-run.test.mts`: build a synthetic record, cast `new SessionSupervisor()` to reach `recordProviderLimit` and `mapAgentEvent`, and give `recordProviderLimit` a record whose `queueDriverEvents` path tolerates a synthetic record (stub `queueDriverEvents` on the cast instance with a no-op). Steps: (a) `recordProviderLimit` refused for `anthropic`, then `agent_end` with an error message and `agent_settled` -> the `runFailed` has `limitProvider: "anthropic"`; (b) next run: `agent_start`, `agent_end` with an error, `agent_settled` and no provider report -> `runFailed` has no `limitProvider` (the model-switch case of finding 2); (c) refused for `anthropic`, then `served` for `openai-codex`, then a failed run -> no `limitProvider`; (d) refused, then a cancelled run, then a failed run -> no `limitProvider`. Run with `pnpm build:shared && node --test packages/pi-sdk-driver/test/limit-provider-tag.test.mts`. It fails before the fix because `limitProvider` does not exist.
  - Desktop regression test: add "a failure that names a refusing provider sends no notification after the status cleared" to `apps/desktop/tests/core/limit-status.spec.ts`. With thread A not selected, inject `refused` for `anthropic` (no reset), then `served` for `anthropic` (the status clears), then a `runFailed` for thread A with `limitProvider: "anthropic"`, then a `runFailed` for thread B with no `limitProvider`. Assert the log has no entry with thread A's `sessionRef` and exactly one with thread B's. Before the fix, A's failure notifies, because the tracker was cleared (finding 3's race, made deterministic).
  - Update the existing tests that inject a `runFailed` for a refused thread (if any in `limit-status.spec.ts`) to carry `limitProvider`. The real-chain scenario test needs no change: the driver now tags its failures.
- [x] R1.3 (finding 4, rule 2: a check fails falsely after 21:00 local time). Contract change: scenarios "Several threads refused by one provider give one entry and one notification" and "A paired simulator shows the limit and clears it" now accept "Back on <weekday> at <time>" for a reset on the next day. Change the detail regex in `apps/desktop/tests/core/limit-status.spec.ts` (around line 168) to `/^Back (?:at|on [A-Z][a-z]+ at) \d{2}:\d{2}(?:\s?[AP]M)? \(in (2 hr 59|3 hr 0) min\)\. 2 threads stopped\.$/`. In `apps/ios/PiUITests/DesktopE2ETests.swift` (around line 142), assert `detail.label.hasPrefix("Back at") || detail.label.hasPrefix("Back on")`. Check `apps/desktop/tests/production/ios-app.spec.ts` near line 300 for a `Back at` assertion and widen it the same way if there is one.
- [x] R1.4 (finding 5, rule 1: the scenario contradicts the requirement). Contract change only: the scenario "The status lines read plainly" now lists the ChatGPT line before the Claude line. The test and the code already use this order. No code change.
- [x] R1.5 Commit the spec edits in `openspec/changes/global-limit-status/specs/` with these fixes, run every scenario's `Verified by` command touched by R1.1 to R1.4 plus the two new regression tests, and push.

All five findings are accepted. None is refuted.
