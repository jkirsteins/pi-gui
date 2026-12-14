---
id: TASK-281.17
title: >-
  Window error and rollback state survives state pushes and never lands on a
  newer draft
status: Done
assignee: []
created_date: '2026-12-12T04:27:40Z'
updated_date: '2026-12-14T09:56:11Z'
labels:
  - desktop
  - renderer
  - ux
dependencies: []
references:
  - apps/desktop/tests/core/composer-image-limits.spec.ts
  - TASK-204.6
  - TASK-204.9
parent_task_id: TASK-281
priority: medium
type: bug
ordinal: 377000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-11 by the TASK-204.6 implementer (composer actions on the action helper) while fixing a flake in composer-image-limits.spec.ts that failed 7 of 20 runs on jk too.

Bug: some errors are set only in the renderer, for example "image too large" on a drop or paste. `setComposerLimitError` writes them into the window's own copy of the app state (`lastError`). Any state push from main replaces that copy, and the pushed state has no such error, so the banner disappears milliseconds after it shows. In the test, the push was main marking the newly opened thread as viewed, about 250 ms after it opened. For the user, an error can flash and vanish before it can be read whenever anything else changes at the same moment.

TASK-204.6 fixed only the test (it waits for that push before dropping the file; 30 of 30 runs pass). Product behaviour is unchanged.

Fix direction (structural): keep window-owned errors outside the state main pushes, so a push cannot erase them. This matches TASK-204's renderer-owned UI state direction. It touches the composer error banner whose future TASK-204.9 decides, so TASK-204.9 should take this into account.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An error set in the window (for example image too large) stays visible after an unrelated state push from main, until the user dismisses it or acts
- [ ] #2 A test pushes state from main after such an error and checks it is still shown
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-281.14: New thread: a late failed start shows its error on a newer draft
Open review finding of PR #85 (TASK-62), merged with it at the user's request after the review round limit.

use-new-thread-controller.tsx (around line 362): start a thread in a Worktree and let the start fail slowly in git. Before it answers, open New thread again and type a new draft. When the old start's failure arrives, its `worktree add` error shows on the new draft, which was never sent. PR #85 added "show the error and keep the prompt" for failed starts but does not check that the answer still belongs to the current New thread screen. A successful start already makes that check.

Fix: apply the same "answer belongs to the current screen" check before showing a failed start's error. Reproduced in Electron by the PR #85 reviewer (see that PR's review log).

Acceptance criteria of TASK-281.14:
- [ ] #1 A failed start whose answer arrives after the New thread screen was reopened shows no error on the new draft
- [ ] #2 A test covers the late-failure case

### TASK-281.18: Composer: an older failed send can overwrite a newer rejected draft
Found in the review of PR #100 (TASK-204.6, migrate-composer-actions), filed as a NOTE. It was not introduced by that PR: the same probe fails on the merge base.

Steps: send message A, then, while A is still pending, type and send B, which clears the composer. A fails and its rollback puts "first attempt" back into the empty textarea. Then B is rejected. B's rollback sees a non-empty composer, treats A's text as fresh user input, and does not restore B. The composer ends with "first attempt" and B's text ("second attempt") is lost.

The cause is the "only restore if the user did not type meanwhile" rule in use-session-composer.tsx (composerDraftRef.current === ""). It cannot tell an older send's rollback apart from real typing. The reviewer's Electron probe got "first attempt" instead of "second attempt" on both the reviewed head and the merge base (races.log, base-race.log in the reviewer's scratch folder).

Acceptance criteria of TASK-281.18:
- [ ] #1 When an older send fails and a newer send is then rejected, the composer shows the newer send's text and nothing the user typed is lost
- [ ] #2 A core e2e test reproduces the sequence and fails on the current code

OpenSpec change: window-owned-composer-errors (lead thread, epic workflow). User decision 2026-12-14: a window-set error clears when the user sends, adds an accepted attachment, or switches thread; typing does not clear it; a state push from main never clears it; no close button.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #133: https://github.com/jkirsteins/pi-gui/pull/133
<!-- SECTION:FINAL_SUMMARY:END -->
