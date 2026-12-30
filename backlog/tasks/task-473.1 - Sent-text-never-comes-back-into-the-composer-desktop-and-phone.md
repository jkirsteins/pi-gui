---
id: TASK-473.1
title: Sent text never comes back into the composer (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-29T14:38:18Z'
labels:
  - desktop
  - composer
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 638000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: likely cause of "the message remains in the input box although it was sent". The draft save fires 350 ms after typing (use-composer-draft-sync.ts). If main applies it before the send, setComposerDraftForSession(..., "persist") sets a new sync nonce and pushes state (batched every 50 ms). clearComposerDraftForSubmit marks local edits acknowledged, so the hydration effect adopts the late push holding the old text. Main then clears the draft with composerDraftsBySession.delete without a new nonce, so the window never sees the empty draft. A second Enter sends twice. Main stalls (TASK-281.41) widen the window. The existing test (composer-draft-sync.spec.ts) holds the save before its handler runs, so this path is not covered.
Scope: after a submit the window ignores draft syncs from before the send, and main publishes the cleared draft with a new nonce. First reproduce with a test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test lets a draft save reach the host, holds the update, sends, releases the update, and the composer stays empty, for both surfaces
- [ ] #2 The test fails on the code before the fix
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-composer-sent-text-resurrection. Scope decided: desktop fix only; the phone rule (a late draft update never brings sent text back) goes into TASK-473.4, added by the workflow thread.

2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. The desktop race (late persist push after Enter) is fixed in the shared core's draft handling, and the same rule holds on the phone.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #307: https://github.com/jkirsteins/pi-gui/pull/307
<!-- SECTION:FINAL_SUMMARY:END -->
