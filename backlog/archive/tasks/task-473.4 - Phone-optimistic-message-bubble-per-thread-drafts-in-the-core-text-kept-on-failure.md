---
id: TASK-473.4
title: >-
  Phone: optimistic message bubble, per-thread drafts in the core, text kept on
  failure
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-26T03:43:20Z'
labels:
  - ios
  - remote
  - ux
dependencies:
  - TASK-473.5
  - TASK-473.12
  - TASK-473.3
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 641000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the phone draws no bubble of its own (crates/pi-remote-core/src/app.rs act/send_command only adds a PendingCommand; the composer pending flag drives just the button spinner). ComposerBar.submit (apps/ios/Pi/Views/ComposerBar.swift) clears the text whatever happens, so a refused, too long, failed or "Not confirmed" send loses it. The draft lives only in SwiftUI @State, and the iPhone stack layout gives ThreadScreen no .id(thread.id) (RootView.swift), so drafts, folds and scroll state leak between threads. The field is cleared after core.send, so it waits for the core's render.
Scope: the core adds a local user item under the client id (sending -> sent -> delivered, or failed with Retry), dropped when the real entry arrives; drafts move into the core per thread; the field clears at once and the text returns or stays as a failed bubble on any error; .id(thread.id) on the iPhone layout. Depends on the demo latency seam, the client id slice and the desktop outcome slice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With demo replies delayed, a sent message shows at once as a sending bubble
- [ ] #2 A refused or unconfirmed send keeps the text as a failed bubble with Retry
- [ ] #3 A draft typed in one thread does not show in another
- [ ] #4 A draft update from before a send never brings the sent text back into the phone composer (core test)
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-26T03:43:20Z

---

Duplicate of TASK-473.7: merged into it in the 2026-12-26 reshape of TASK-473 (desktop and phone share one client core).

---
<!-- COMMENTS:END -->
