---
id: TASK-360.32
title: iOS composer and activity indicators match the desktop app
status: Done
assignee: []
created_date: '2026-12-16T23:32:40Z'
updated_date: '2026-12-17T17:33:39Z'
labels:
  - ios
  - remote
  - ui
dependencies:
  - TASK-360.31
parent_task_id: TASK-360
priority: high
type: enhancement
ordinal: 546000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The phone's composer and its activity feedback should look and behave like the desktop app, so the phone feels like the same product and nothing ever looks frozen. See the desktop composer in `apps/desktop/src/features/conversation`; the iOS composer is `apps/ios/Pi/Views/ComposerBar.swift`.

Part of the iOS polish the user asked for on 2026-12-17 ("Please make this goooooooood"). The user split TASK-360.31 into three parts on 2026-12-17: TASK-360.31 builds the shared theme (the desktop's colours, type, spacing and icons mapped to SwiftUI), the layout fixes, the thread list as the desktop sidebar, and the Back fix. This task builds on that theme. The desktop app is the reference, mapped to native SwiftUI, with no web view. Client logic stays in the Rust core (`crates/pi-remote-core`); add view-model fields there only where a screen needs data the core does not expose. The iOS guardrails of TASK-360.20 apply. Verify with UI tests against the demo host, and with simulator screenshots next to the matching desktop screen, shown to the user on the approval cards.

This task and its sibling part run at the same time after TASK-360.31 merges. Both touch the thread screen (`apps/ios/Pi/Views/ThreadScreen.swift`), so keep edits there small and merge `jk` in when the sibling lands. TASK-360.11 (new threads from the phone) waits on both.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.31, TASK-360.33, TASK-360.11
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The composer matches the desktop composer's look and behaviour where it fits the phone: multi-line text, Send, steer or queue while a thread runs, Stop, and disabled or stale states
- [ ] #2 Activity is always visible: a running thread, a streaming reply, a sending command or answer, loading of older pages, and the connection state
- [ ] #3 The composer looks the same as the desktop composer: one rounded framed box holding the card row, the multi-line field, the model and effort chips, the activity spinner, the + button and the rounded Send button with an up arrow
- [ ] #4 Every tappable control in the composer and activity area uses the shared 44-by-44-point minimum touch size from the theme
- [ ] #5 The app builds and the iOS guardrails pass (`pnpm check:ios`); screen work is checked by focused UI tests run one at a time with `ios.mjs test --only`, on a reused per-worktree simulator, never the whole UI or e2e suite (user rule of 2026-12-17); the user also checks the TestFlight build
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added by the user on 2026-12-17: 'I want the text entry/card form to be the same looking as in the electron app, AND I want the touch targets to be appropriately sized for phone'. The user's reference (desktop composer, dark): one rounded framed box with a light border. Inside it, at the top, the card row as a rounded inset bar (e.g. 'Stage: Build' with a chevron to open and an x to dismiss). Below it the multi-line text field with the placeholder 'Ask pi to inspect the repo, run a fix, or continue the current thread...'. At the bottom, a row of rounded chips (model 'claude-bridge:claude-opus-5-5', effort 'medium'), a small spinner while running, and on the right a '+' button and a square rounded Send button with an up arrow.

Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.

2026-12-17: the user changed the iOS test rule (via the epic workflow): focused UI tests on a reused simulator are allowed, and the whole suite is never run. AC #3 was reworded to match. This task also makes `ios.mjs test` reuse one simulator per worktree, and adds `ios.mjs prune-simulators`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #189: https://github.com/jkirsteins/pi-gui/pull/189
<!-- SECTION:FINAL_SUMMARY:END -->
