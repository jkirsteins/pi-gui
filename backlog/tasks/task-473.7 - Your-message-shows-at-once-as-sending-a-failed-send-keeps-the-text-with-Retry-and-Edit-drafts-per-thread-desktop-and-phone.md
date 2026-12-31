---
id: TASK-473.7
title: >-
  Your message shows at once as sending; a failed send keeps the text with Retry
  and Edit; drafts per thread (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-31T18:13:39Z'
labels:
  - desktop
  - ux
dependencies:
  - TASK-473.17
  - TASK-473.12
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 644000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's symptom "the message disappears and appears later with no indication". The renderer draws no row of its own; main adds the user row only after ensureSessionReady, waitForStartingPrompt, reload settling and persistSnapshot (app-store-composer.ts, session-supervisor.ts), which can take seconds. The only feedback is "Sending..." on the button. composer-send and action-feedback specs currently require the row only after main's handler is released; this slice changes that contract.
Scope: on Enter the renderer adds an optimistic user row keyed by the client id, marked sending; main's row replaces it in place; on failure the row shows Failed with Retry and Edit (the text also goes back to the composer as today). Queued and steered messages get the same treatment. Depends on the client message id slice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 With the host's send held, the message shows in the transcript marked sending within 150 ms, on desktop and phone
- [x] #2 When the confirmed copy arrives it replaces the optimistic item with no duplicate
- [x] #3 A refused, failed or unconfirmed send leaves a Failed item with Retry and Edit and the text is not lost
- [x] #4 A sent message moves into the transcript at once, on desktop and phone (queued messages: TASK-473.23)
- [x] #5 A failed send stays in the transcript with a red "Failed to send" caption and Retry, like iMessage, and its text is not lost
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: absorbs TASK-473.4 (phone optimistic bubble, per-thread drafts, text kept on failure). Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. TASK-473.4's audit notes still apply: ComposerBar clears text whatever the outcome, iPhone ThreadScreen lacks .id(thread.id), the core adds no local item.

2026-12-28 user requirement, given in the TASK-349 thread, in the user's words: "The phone must assume optimistic delivery" and "Message delivery must use sms conventions. Move the message immediately into the transcript. If send fails, show a red message failed to send caption like iMessage does, with retries". The workflow lead decided that it is built here (sends) and in TASK-473.23 (queue changes), once for desktop and phone, not in TASK-349. To settle in discuss: whether a message queued for the next turn also goes into the transcript at once, which would replace the separate queued list.

2026-12-27 user rule (via TASK-349): "Message delivery must use sms conventions. Move the message immediately into the transcript. If send fails, show a red message failed to send caption like iMessage does, with retries". Workflow decision on the open point: a message queued for the next turn also goes into the transcript at once, marked as queued (with its queue actions), instead of only a separate queued list. A failed send stays in the transcript with a red "Failed to send" caption and Retry; the text is not put back into the composer. This replaces any interim "text back in the composer" behaviour from TASK-473.3.

2026-12-28 from TASK-473.3: the phone core clears the draft before it finds a message too long to send (crates/pi-remote-core/src/app.rs: act clears the draft, then send_command_as sets "Too long to send." and restores nothing), so the text is lost. This path must also end as a Failed item with its text kept (criteria #3 and #6), with a test.

2026-12-28 from TASK-473.3: pi saves an accepted message a moment after it takes it; if the thread's process crashes in that moment, the message is lost after the desktop already answered ok (reproduced by the TASK-473.3 designer in a test copy). The desktop window has the same gap today. Since the sent message stays in the transcript by its client id, a message whose id never reaches the transcript (after the thread's process ended or restarted) must turn into the Failed item with Retry, not vanish.

2026-12-29 from TASK-473.31 (one simulator recording on a busy Mac, cause not confirmed): on the iPhone a sent message only fades in at its final place; no frame shows the slide from the bottom that the code intends. Likely cause: the slide transition in apps/ios/Pi/Views/MessageView.swift is set on a part inside the message row, not on the row itself. Since this task rebuilds how a sent message appears, confirm and fix it here, or remove the dead slide code.

2026-12-30 OpenSpec change: optimistic-sent-messages. Confirmed understanding: a failed send stays in the transcript with Retry and Edit on both surfaces (text not put back into the composer), failed messages survive an app restart, queued messages show in the transcript with their actions instead of the separate list, and a message lost in a crash right after pi took it becomes a failed one. Dropped criterion "A draft typed in one thread does not show in another": it already works and is tested on both surfaces. Slash and shell commands keep today's behaviour.

2026-12-30 workflow decision: split by message state. This task delivers the sending and failed rows (with Retry and Edit). Queued messages in the transcript moved to TASK-473.23; criterion #5's queued part is done there, and the queued list above the input box stays until then.

2026-12-31 merged in PR #322 (merge commit 25f62b26e). Criterion #4 now names only sent messages: the queued part is criterion #4 of TASK-473.23, as the workflow lead decided on 2026-12-30.

Known limits: a message in pi's queue is still lost when the app is killed. Text whose first save failed or took over 2 seconds is lost if the app is then killed before pi saves it. On the phone, a failed message keeps its text but not its attachments after an app restart. With a desktop app older than protocol 16, Retry after a lost connection can deliver twice.

Tests: the desktop window and iPhone scenario checks last ran on 3043994c3. The merged commit 33c99ac28 adds one more update from jk, which changed no desktop or Rust core code; only the GitHub checks ran on it. The thread-pause test "pause and quit waits for the step" passed 1 of 5 runs on this branch and 0 of 4 on clean jk (see TASK-533), so an effect of this change is not fully ruled out.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #322: https://github.com/jkirsteins/pi-gui/pull/322
<!-- SECTION:FINAL_SUMMARY:END -->
