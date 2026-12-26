---
id: TASK-348
title: >-
  Transcript: a jump-to-latest button whenever the view is not at the bottom,
  not only on new activity
status: To Do
assignee: []
created_date: '2026-12-12T11:37:27Z'
updated_date: '2026-12-26T03:49:38Z'
labels:
  - desktop
  - ux
  - transcript
dependencies: []
references:
  - apps/desktop/src/features/conversation/conversation-timeline.tsx
  - apps/desktop/src/features/conversation/hooks/use-timeline-viewport.ts
  - apps/desktop/src/styles/timeline.css
parent_task_id: TASK-473
priority: high
type: enhancement
ordinal: 392000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: users scroll up to re-read something and then have to scroll all the way back down by hand. Transcripts are long (tool rows, long replies), so getting back to the last message takes many scrolls. The user wants a button that is always there when the view is not at the bottom.

What exists today: the timeline already has a jump button (apps/desktop/src/features/conversation/conversation-timeline.tsx, `timeline-jump`, label "New activity below"). The viewport hook (apps/desktop/src/features/conversation/hooks/use-timeline-viewport.ts) shows it only when new content arrived while the view was scrolled up (`newActivity`). Scrolled up in a quiet or finished thread, there is no button. The hook already knows whether the view is following the bottom, and restores each thread's scroll position.

State of the art to draw on (chat apps such as ChatGPT, Claude, Slack "Jump to recent", Discord "Jump to present"): a small floating down-arrow button just above the composer appears once the user is more than a little way from the bottom. It hides at the bottom. It gains a "new messages" style label or badge when content arrives below. One click returns to the latest message and turns on auto-follow again. It has an accessible name and a keyboard shortcut, and honours reduced motion.

Edge cases to cover:
- Near the bottom: a small tolerance, so the button does not flicker from sub-pixel or rubber-band scrolling.
- Streaming while scrolled up: the view never jumps on its own; the button shows that there is new activity.
- Thread switching: a restored position that is not at the bottom shows the button at once.
- Long jumps in the virtualized timeline, where row heights are estimates, still land exactly on the last message after layout settles.
- The user scrolls during the jump: the jump stops and the user keeps control.
- A transcript too short to scroll, an empty thread, or a failed transcript shows no button.
- The button never hides content it should not, or the cards above the composer (questions, approvals), and stays clickable as the composer grows.
- Window resize, and expanding or collapsing rows above, keep the button state right.

Related: TASK-103 (design approval card Confirm button can be off-screen), TASK-281 (responsiveness epic; the timeline is performance sensitive).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the transcript is scrolled away from the bottom by more than a small tolerance, a jump-to-latest button is visible, whether or not new content arrived
- [ ] #2 At the bottom, or within the tolerance, the button is hidden, and it does not flicker while the user scrolls near the bottom
- [ ] #3 When new content arrives while the view is scrolled up, the view does not move on its own, and the button shows that there is new activity
- [ ] #4 Clicking the button, or pressing its keyboard shortcut, brings the last message fully into view and resumes following new output
- [ ] #5 After switching to a thread whose saved position is not at the bottom, the button is visible at once
- [ ] #6 A jump over a long transcript lands on the last message even when row heights were estimated, and scrolling during the jump stops it
- [ ] #7 No button shows for an empty thread, a transcript too short to scroll, or a failed transcript
- [ ] #8 The button has an accessible name, does not cover the cards above the composer, and the jump is instant when reduced motion is on
- [ ] #9 End-to-end tests on the Electron app cover: scrolled up in an idle thread, new output while scrolled up, the jump in a long transcript, thread switching, and the short-transcript case
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-26T03:49:38Z

---

Duplicate of TASK-473.9: merged into it in the 2026-12-26 reshape of TASK-473 (desktop and phone share one client core).

---
<!-- COMMENTS:END -->
