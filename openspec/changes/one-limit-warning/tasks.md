## 1. Texts (design decisions 3 and 6)

- [x] 1.1 Extend "the status lines read plainly" in `apps/desktop/tests/unit/limit-status-text.spec.ts` to the scenario. See it fail.
- [x] 1.2 In `apps/desktop/contracts/limit-status.ts`, add the kind `approaching` with `windowMinutes` and `usedPercent`, and its lines. Round the percentage. Move `windowLabel` there from `context-meter.tsx` as `planWindowLabel` and use it in both places. The hover card's text must not change. Share the "at <time>" text with `refusedDetail`.

## 2. Tracker (design decisions 1 to 3)

- [x] 2.1 Write `apps/desktop/tests/unit/provider-limits.spec.ts` with "the bridge and the built-in provider share one plan status", "old and repeated readings do not warn again and a new period does" and "a limit that other threads clear and reach again notifies once". See them fail.
- [x] 2.2 Add `limits` to `ProviderLimitEvent` and `ProviderLimitReport`, and fill it in `createPlanLimitsExtension`. Update the expected reports in `packages/pi-sdk-driver/test/session-usage.test.mts`.
- [x] 2.3 Change `ProviderLimitTracker` to the account key, the window rules and the notify-once rules.
- [x] 2.4 In `apps/desktop/tests/core/limit-status.spec.ts`, give the `served` event of "entries update and clear on reset or on a served response" billing `apiKey`.
- [x] 2.5 In the same file, "providers that share a label keep one entry each" expects two entries for `anthropic` and `claude-bridge`, which are now one account. Use `openai` and `openai-codex` as the pair that shares a label, and `anthropic` as the third provider.
- [ ] 2.6 Add "the approaching line reaches the phone updates and clears at the reset" to `apps/desktop/tests/unit/phone-view.spec.ts`. Connect a real `ProviderLimitTracker` to the fake host: its `changed` hook sets `providerLimits` in the host's state with a new revision. The tracker uses the real clock and the phone view the fake one, so advance the fake clock after each tracker change. The test needs 1.2 and 2.3, and no change in the phone view.

## 3. Notifications (design decision 5)

- [ ] 3.1 Add "limit notifications reach both devices and follow the settings" to `apps/desktop/tests/unit/thread-notifier.spec.ts`. See it fail.
- [ ] 3.2 Add `notifyProviderLimit` to `ThreadNotifier`, reduce `NotificationManager` to `showLimitNotification`, and connect them in `main.ts`.
- [ ] 3.3 Add "a tap on a limit push opens the thread list" as `a_tap_on_a_limit_push_opens_the_thread_list` to `crates/pi-remote-core/tests/push.rs`. It passes without a code change; it protects the behaviour this change relies on.

## 4. Bridge notices (design decision 4)

- [ ] 4.1 Add "every limit notice text of the bridge is taken over" and "threads of different families near the limit give one line and one notification" to `apps/desktop/tests/core/limit-status.spec.ts`. For the second, use a scripted `claude-bridge` provider that calls `options.onResponse` with the unified headers, and a project extension that sends the notices, as in `quiet-notifications.spec.ts`. See them fail.
- [ ] 4.2 Add `bridge-limit-notice.ts` and call it in `applyHostUiRequest`.

## 5. Close

- [ ] 5.1 Run every scenario check, `pnpm --dir apps/desktop run typecheck`, all of `limit-status.spec.ts`, `quiet-notifications.spec.ts`, `context-meter-plan-limits.spec.ts`, `phone-view.spec.ts` and `session-usage.test.mts`, and the baseline checks in `docs/ci-baseline.md`.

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
