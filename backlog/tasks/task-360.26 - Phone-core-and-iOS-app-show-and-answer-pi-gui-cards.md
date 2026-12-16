---
id: TASK-360.26
title: Phone core and iOS app show and answer pi-gui cards
status: To Do
assignee: []
created_date: '2026-12-16T13:34:40Z'
labels:
  - remote
  - ios
dependencies:
  - TASK-360.9
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 529000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-360.9 ("Answer every pi-gui card from the phone") grew to about 4000 lines. The user split it on 2026-12-16:
- TASK-360.9 keeps the desktop and protocol half. That covers sending the open card and its question records to the phone, loading section text in pages, validated phone answers through the window's own code path, the 64 KB limit, the first-answer-wins race fix, generated protocol types, and an end-to-end run with a Rust test phone.
- This task is the phone half: the scenarios 8 to 12 of the TASK-360.9 design (OpenSpec change `phone-cards`). Start from that design and its spikes.

Scope:
- The Rust phone core (`crates/pi-remote-core`) mirrors the card and question records and loads section text page by page. It answers with an option, text, or both, or dismisses.
- The demo host gets an approval card.
- The iOS app shows cards following the inline question model of TASK-417. A question's content shows in the transcript, open while it waits and folded to the answer after. In workflow threads it carries the label of the subtask that asks. The phone card holds only the answer controls.
- The needs-you mark follows the card.
- When the desktop or the phone answered first, the app shows "Answered on the desktop: X".

Left out (as in TASK-360.9): text and editor prompts, outline folding and word-level change rows (markdown only), attachments, and a "Sent from phone" mark.

The iOS code follows the guardrails of TASK-360.20 (Swift 6 strict concurrency, warnings as errors, SwiftLint, swift-format).

Needs: TASK-360.9 (desktop side and protocol types), which itself merges after TASK-417. TASK-360.10 (TestFlight) waits on this task.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.9, TASK-360.10, TASK-360.19, TASK-417
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone core mirrors open cards and question records and loads each section's text in pages, covered by cargo tests with a card larger than 64 KB
- [ ] #2 From the iOS app the user can answer a card with an option, with text, with both, or dismiss it, and the desktop receives exactly that answer
- [ ] #3 A question's content shows in the phone transcript where it was asked, open while waiting and folded to its answer after; in workflow threads it carries the asking subtask's label; the phone card holds only the answer controls
- [ ] #4 When the other side answered first, the app shows who answered and what, and changes nothing
- [ ] #5 iOS UI tests against the demo host and one end-to-end test against a real desktop through a local relay cover every criterion above
<!-- AC:END -->
