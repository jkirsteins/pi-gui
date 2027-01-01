---
id: TASK-533
title: 'Desktop e2e: fix four tests that fail on jk and one flaky quit-now test'
status: To Do
assignee: []
created_date: '2026-12-29T01:20:45Z'
updated_date: '2026-12-31T17:56:26Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 749000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: these desktop e2e tests fail the same way on a clean origin/jk checkout. Found during the review of PR #296 (TASK-530, color-coded transcript event boxes), which did not cause them:
- extension-custom-messages "show like terminal pi": the sidebar shows the thread as unseen.
- runtime-process "a family runtime crash leaves shared MCP servers...": Shared A missing.
- sidebar-quick-answers "merge from the sidebar joins the merge queue": the queue row is missing.
- thread-pause "pause and quit waits for the step": wrong composer draft.
Also flaky: thread-pause "quit now during the wait" (2 of 3 fail under load; passed in a clean jk run).

Logs: seven-base.log and seven-mine.log in the TASK-530 scratch folder (deleted with that worktree).

Related tasks: TASK-530.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The four listed tests pass on jk
- [ ] #2 thread-pause "quit now during the wait" passes reliably in repeated runs
- [ ] #3 extension-continuation "keeps no-tool continuation replies separate and completes only after settlement" passes on jk
- [ ] #4 extensions-dialogs "renders extension dialogs in the Electron surface and routes responses back to the session" passes on jk, and it is known whether the app dropped the dialog text
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30 from TASK-473.33 (change seed-usable-test-model): one more test fails on jk, with and without the test model repair of that task. apps/desktop/tests/core/extension-continuation.spec.ts, "keeps no-tool continuation replies separate and completes only after settlement": the thread's sidebar row shows "unseen" where the test does not expect it. extension-custom-messages in this task shows the same sign, so the cause may be shared (not verified). Seen on commit 79efa467f. The user chose to add it here.

2026-12-30 from TASK-473.33 (change seed-usable-test-model): a second test fails on jk, with and without the test model repair of that task. apps/desktop/tests/core/extensions-dialogs.spec.ts, "renders extension dialogs in the Electron surface and routes responses back to the session": the dialog text "Approve this change." is missing. Check first whether the app really drops the dialog text: if so, users see an approval dialog without its explanation, and the priority may need to go up. Seen on commit 79efa467f.

Correction to the extension-continuation note above: the workflow lead of TASK-473 chose to add both tests here, not the user.

2026-12-30 correction from TASK-473.33 to the extensions-dialogs note above: without the test model repair, the test fails earlier, because Send is disabled. The missing text "Approve this change." shows only when the thread has a usable model. It is also missing with gpt-4o and without the repair, so the repair is not the cause. To reproduce it, use a usable model.

2026-12-31 from TASK-473.7 (PR #322): three more desktop tests fail the same way on clean jk 7d8143651, all from the new thread activity line in the sidebar (written by a small model) that the tests were not adapted to. disk-space.spec.ts:483 and :537 look for "Start reply" in the whole window and now find two matches (the activity line shows it too); with the search limited to the transcript both passed. billing-stop.spec.ts:41 expects one model request and counts three (stops at line 84); the two extra are the activity line's requests, the thread itself made one. The rest of billing-stop after line 84 has not run on either build. No app fault seen. Fix: scope text searches to the transcript and count only the thread's model requests.
<!-- SECTION:NOTES:END -->
