## Why

The user said: "I get a ton of notifications from individual threads about approaching rate limits. Whereas I should get one limit and have some visibility inside the app when we're approaching thresholds. Phone and desktop both" and "I also don't want to be spammed multiple times from different threads".

The Claude bridge sends these warnings itself. It removes repeats only inside one process, and pi-gui runs one process per thread family. So each family warns again, at each 5% step, on the Mac and on the phone.

## What Changes

- The app takes over the bridge's limit notices, whichever bridge version sends them. They show no toast and send no notification or push, in any thread.
- The sidebar strip and the phone banner show a line while a plan window (5-hour or weekly) is at least 80% used: "Anthropic plan: 82% of 5-hour limit used" / "Resets at 17:00 (in 2 hr 15 min)."
- The app sends one Mac notification and one phone push for each event: approaching, reached, and extra usage starting. No thread repeats it.
- Limit events now reach the phone as pushes from the app. A tap opens the app on the thread list.
- `claude-bridge` and `anthropic` on a plan sign-in count as one Anthropic plan.

Out of scope: a threshold setting, an always-visible usage display, remembering sent notifications across a restart, API key limit percentages, resuming stopped threads (TASK-502.7), removing the bridge (TASK-470.11), changes to the context meter's hover card or the thread status line.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `provider-limit-status`: the approaching line, one status per plan, one notification per event.
- `desktop-notifications`: bridge limit notices notify nobody; limit notifications also go to the phone.
- `remote-client-core`: a tap on a push that names no thread opens the thread list.

## Impact

- `packages/session-driver/src/types.ts`, `packages/pi-sdk-driver/src/session-usage.ts`
- `apps/desktop/electron/conversation/provider-limits.ts`, a new `bridge-limit-notice.ts` next to it, `electron/application/app-store.ts`
- `apps/desktop/electron/platform/thread-notifier.ts`, `notification-manager.ts`, `electron/main.ts`
- `apps/desktop/contracts/limit-status.ts`
- No change to the remote protocol, the Rust core, the relay, the iOS app or the bridge patch.
