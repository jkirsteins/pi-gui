## Why

A task lead can merge a pull request with no card: with Merge on "Lead decides", or as an epic workflow subtask lead on the user's standing approval. Today the user gets no notice of such a merge. So something can land on the base branch and the user never learns of it. Backlog task: TASK-490.

## What Changes

- When `set_stage` to done finds the pull request merged, and the user did not approve that merge, the lifecycle plugin announces it once. The announcement has the merge line: the pull request number, the base branch, who merged it and the first line of the task summary.
- When a Done card follows (Done on "Ask me"), the announcement is that card's notification: its heading becomes `<merge line> Mark <task> done?`, and the card is marked `alwaysNotify`, so it notifies whatever the notification settings are. So the Mac and the phone both get one combined notice. (On the Mac a later notice of a thread replaces the earlier one, so two notices would differ between the platforms.)
- When no Done card follows (Done on "Lead decides", or a workflow subtask lead), the plugin emits a new bus event `pi-gui:merge-notice`. The desktop shows it as one Mac notification and sends one phone push, ignoring the notification settings.
- Both forms use the thread title as the title, and both target the lead thread. Clicking or tapping opens it.
- The plugin saves the number of the pull request it announced, so the announcement comes once, also after a restart.
- A merge the user approved (merge card, or telling the lead to merge) is not announced. Its Done card notifies as today.

Not changing: the other notification rules, the rule that the phone push follows the desktop notification, and the relay. The relay still sees only the generic text; the merge text goes in the sealed notice the bridge already builds from the push's title and body. The inbox is TASK-491 and is out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-notifications`: adds the announcement of merges the user did not approve, and the `alwaysNotify` card marker.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (`set_stage` done path), `plugins/lifecycle/src/state.ts` (new field `mergeNoticeSent`), new `plugins/lifecycle/src/merge-notice.ts`.
- `packages/session-driver/src/types.ts` and `packages/pi-sdk-driver/src/session-supervisor.ts` (`alwaysNotify` on a select request).
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`, `apps/desktop/electron/runtime/runtime-bridges.ts`, `apps/desktop/electron/platform/thread-notifier.ts` (`notifyMerge`, `alwaysNotify`), `apps/desktop/electron/main.ts` (wiring).
- No change to the relay, the Rust bridge or the iOS app.
