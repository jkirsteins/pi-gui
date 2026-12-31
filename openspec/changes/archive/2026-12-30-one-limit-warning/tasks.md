## 1. Texts (design decisions 3 and 6)

- [x] 1.1 Extend "the status lines read plainly" in `apps/desktop/tests/unit/limit-status-text.spec.ts` to the scenario. See it fail.
- [x] 1.2 In `apps/desktop/contracts/limit-status.ts`, add the kind `approaching` with `windowMinutes` and `usedPercent`, and its lines. Round the percentage. Move `windowLabel` there from `context-meter.tsx` as `planWindowLabel` and use it in both places. The hover card's text must not change. Share the "at <time>" text with `refusedDetail`.

## 2. Tracker (design decisions 1 to 3)

- [x] 2.1 Write `apps/desktop/tests/unit/provider-limits.spec.ts` with "the bridge and the built-in provider share one plan status", "old and repeated readings do not warn again and a new period does" and "a limit that other threads clear and reach again notifies once". See them fail.
- [x] 2.2 Add `limits` to `ProviderLimitEvent` and `ProviderLimitReport`, and fill it in `createPlanLimitsExtension`. Update the expected reports in `packages/pi-sdk-driver/test/session-usage.test.mts`.
- [x] 2.3 Change `ProviderLimitTracker` to the account key, the window rules and the notify-once rules.
- [x] 2.4 In `apps/desktop/tests/core/limit-status.spec.ts`, give the `served` event of "entries update and clear on reset or on a served response" billing `apiKey`.
- [x] 2.5 In the same file, "providers that share a label keep one entry each" expects two entries for `anthropic` and `claude-bridge`, which are now one account. Use `openai` and `openai-codex` as the pair that shares a label, and `anthropic` as the third provider.
- [x] 2.6 Add "the approaching line reaches the phone updates and clears at the reset" to `apps/desktop/tests/unit/phone-view.spec.ts`. Connect a real `ProviderLimitTracker` to the fake host: its `changed` hook sets `providerLimits` in the host's state with a new revision. The tracker uses the real clock and the phone view the fake one, so advance the fake clock after each tracker change. The test needs 1.2 and 2.3, and no change in the phone view.

## 3. Notifications (design decision 5)

- [x] 3.1 Add "limit notifications reach both devices and follow the settings" to `apps/desktop/tests/unit/thread-notifier.spec.ts`. See it fail.
- [x] 3.2 Add `notifyProviderLimit` to `ThreadNotifier`, reduce `NotificationManager` to `showLimitNotification`, and connect them in `main.ts`.
- [x] 3.3 Add "a tap on a limit push opens the thread list" as `a_tap_on_a_limit_push_opens_the_thread_list` to `crates/pi-remote-core/tests/push.rs`. It passes without a code change; it protects the behaviour this change relies on.

## 4. Bridge notices (design decision 4)

- [x] 4.1 Add "every limit notice text of the bridge is taken over" and "threads of different families near the limit give one line and one notification" to `apps/desktop/tests/core/limit-status.spec.ts`. For the second, use a scripted `claude-bridge` provider that calls `options.onResponse` with the unified headers, and a project extension that sends the notices, as in `quiet-notifications.spec.ts`. See them fail.
- [x] 4.2 Add `bridge-limit-notice.ts` and call it in `applyHostUiRequest`.

## 5. Close

- [x] 5.1 Run every scenario check, `pnpm --dir apps/desktop run typecheck`, all of `limit-status.spec.ts`, `quiet-notifications.spec.ts`, `context-meter-plan-limits.spec.ts`, `phone-view.spec.ts` and `session-usage.test.mts`, and the baseline checks in `docs/ci-baseline.md`.

## Review fix round 1

Reviewed at `8d2abe6d0`. Findings 1, 2, 3, 5, 6 and 7 are accepted. Finding 4 is refuted. All fixes were run in a copy: each named test fails on `8d2abe6d0` and passes with the fix. The full diff, with the tests, is `designer-r1/fix-round-1.diff` in the task's scratch folder. Write each test first and see it fail.

- [x] R1.1 (finding 1: a late reading just after the reset warns again) In `provider-limits.ts`, add `expired: boolean` to `PlanWindow`. The window's timer sets it instead of deleting the window. `statuses()` skips expired windows. `readWindow` changes no percentage of an expired window. In the refused case, keep a notified reset until it is past by `RESET_TOLERANCE_MS`. Tests in `provider-limits.spec.ts`: the two late readings of R1.6, and a new "a late refusal of a period that ended does not notify again". Give `tracked()` an optional `now`.
- [x] R1.2 (finding 2: a delayed or different refusal takes over the line in silence) In the refused case of `applyState`: ignore a refusal whose reset has passed. While refused, ignore a reset that is earlier than the shown one by more than the tolerance. Take over a later reset, re-arm the timer, and run the same notified-resets check as a first refusal. A refusal that only adds a reset to a line without one does not notify. New test: "only a refusal with a new and later reset replaces the reached line and notifies".
- [x] R1.3 (finding 3: a provider with the id `anthropic-plan` shares the plan's account) Delete `ANTHROPIC_PLAN`. `accountKey` returns `claude-bridge` for `anthropic` unless billing is `apiKey`, else the provider id. New test: "a provider named like the old plan key is its own account".
- [x] R1.4 (finding 5: one model's weekly limit becomes the plan's weekly window) In `session-usage.ts`, give `parsePlanLimitHeaders` a third parameter `modelWeekAsWeekly = true` and pass it to `claimWindowMinutes`. With `false`, only the exact claim `seven_day` is the weekly window. `createPlanLimitsExtension` uses `false` for the event's `limits` only. The meter keeps the default, so its text does not change. New test in `session-usage.test.mts`: "a model's weekly limit is not reported as the plan's weekly window". It checks the event (85%) and the meter (still 100%).
- [x] R1.5 (finding 6: a limit push is lost while the phone bridge starts) Export `LIMIT_PUSH_THREAD`. In `RemoteBridgeOwner`, keep `relayReady`, which is true after the status `connected` or `outdated` and false after any other status and in `clearPhones`. While it is false and phone access is on, `pushToPhone` holds a `limits` push with its time. When it becomes true, send the held pushes that are at most 5 minutes old and drop the others. Waiting for the process alone is not enough, because the Rust bridge drops a push before the relay's `ready`. New test in `remote-bridge-owner.spec.ts`: "a limit push waits for the relay connection, for at most five minutes".
- [x] R1.6 (finding 7: the check passes with a one-second tolerance) In "old and repeated readings do not warn again and a new period does", use R plus 2 minutes for the 85% reading, and add the 86% and 97% readings just after R. Mutation check: set `RESET_TOLERANCE_MS` to 1000, see the test fail, and undo it.
- [x] R1.7 Run all scenario checks, `provider-limits.spec.ts`, `remote-bridge-owner.spec.ts`, `thread-notifier.spec.ts`, `phone-badge.spec.ts`, `phone-view.spec.ts`, all of `limit-status.spec.ts`, `context-meter-plan-limits.spec.ts`, `pnpm --filter @pi-gui/pi-sdk-driver test`, and the desktop typecheck. Commit the spec, design and tasks edits of this round with the fixes.

Finding 4 is refuted. It needs a rejected reply with `isUsingOverage: true` and no `overageStatus`. Claude Code computes `isUsingOverage` as `status === "rejected" && (overageStatus === "allowed" || overageStatus === "allowed_warning")` and copies both fields into the event, so the bridge never gets that input. The header is there and the app reads `extraUsage`. The repro built the input by hand.

Four reviewer repros still fail after the fixes, for known reasons: the two for finding 4; "a model-specific rejection", which calls `parsePlanLimitHeaders` without the new parameter; and the one for finding 6, whose fake bridge never reports `connected`.

### Contract changes in this round

- Reworded: the `provider-limit-status` scenario "Old and repeated readings do not warn again, and a new period does". The second reset is R plus 2 minutes, not 1 second, and two late readings come just after R. Its name and check command are unchanged.
- Added and removed: none. The other findings get regression tests only.

## Review fix round 2

Reviewed at `364b88779`. The one finding is accepted (rule 4). The fix was run in a copy: the new test fails on `364b88779` and passes with the fix, and the reviewer's three "held push" repros pass. The full diff, with the test, is `designer-r2/fix-round-2.diff` in the task's scratch folder.

- [x] R2.1 (a held limit push can reach a phone that was confirmed later, or arrive after phone access went off and on) In `apps/desktop/electron/remote/remote-bridge-owner.ts`, set `this.heldLimitPushes = []` as the first statement of `confirmPhone`, before it posts `confirm`, and as the first statement of `stop`. Above the line in `confirmPhone`, add the comment "The bridge pushes to the phone confirmed last, so an older push would reach the wrong one." Do not clear in `endChild`: a relay URL change also calls it, and the phone stays the same. Test first, in `apps/desktop/tests/unit/remote-bridge-owner.spec.ts`: "a held limit push never reaches a phone confirmed later or outlives phone access". It covers the phone swap, a normal reconnect of the same phone, and phone access off and on. Mutation checks: remove each of the two lines in turn, see the test fail, and undo it.
- [x] R2.2 Run `remote-bridge-owner.spec.ts`, `thread-notifier.spec.ts`, `phone-badge.spec.ts` and the desktop typecheck. Commit the design and tasks edits of this round with the fix.

Why two places are enough:

- In the Rust bridge, only `confirm` sets a new confirmed phone. Main posts `confirm` only from `confirmPhone`, and the bridge handles main's messages in order. So a push that main posted before the confirm goes to the old phone or to none, and a push still held is dropped before the confirm is posted. The order of the relay events does not matter.
- `revokePhone` needs no clear. A revoke leaves no confirmed phone, also when it declines a waiting phone, and the bridge drops a push when there is none. The next phone needs a confirm.
- A crash or unreadable saved phones stop the bridge until phone access goes off and on, which clears the held pushes.

### Contract changes in this round

- None. No scenario or check command changed.

## Scenario checks

### provider-limit-status

#### The sidebar shows one limit strip for the whole app

- Several threads refused by one provider give one entry and one notification: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "several threads refused by one provider give one entry and one notification"`

#### The limit status clears on its own

- Entries update, and clear on reset or on a served response: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "entries update and clear on reset or on a served response"`
- Extra usage shows one entry and one notification, and clears on the plan: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "extra usage shows one entry and one notification and clears on the plan"`

#### Limit texts are plain and say when the limit is restored

- The status lines read plainly: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/limit-status-text.spec.ts -g "the status lines read plainly"`

#### The app warns once when a plan window is at least 80% used

- Threads of different families near the limit give one line and one notification: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "threads of different families near the limit give one line and one notification"`
- Old and repeated readings do not warn again, and a new period does: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/provider-limits.spec.ts -g "old and repeated readings do not warn again and a new period does"`
- The approaching line reaches the phone, updates and clears at the reset: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the approaching line reaches the phone updates and clears at the reset"`

#### One Anthropic plan is one account

- The bridge and the built-in provider share one plan status: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/provider-limits.spec.ts -g "the bridge and the built-in provider share one plan status"`

#### Reached and extra usage notify once, and replace the approaching line

- A limit that other threads clear and reach again notifies once: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/provider-limits.spec.ts -g "a limit that other threads clear and reach again notifies once"`

### desktop-notifications

#### The Claude bridge's limit notices notify nobody

- Every limit notice text of the bridge is taken over: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/limit-status.spec.ts -g "every limit notice text of the bridge is taken over"`

#### A limit notification goes to the Mac and the phone

- Limit notifications reach both devices and follow the settings: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "limit notifications reach both devices and follow the settings"`

### remote-client-core

#### A tap on a push that names no thread opens the thread list

- A tap on a limit push opens the thread list: `node scripts/check-cargo-test.mjs pi-remote-core push a_tap_on_a_limit_push_opens_the_thread_list`
