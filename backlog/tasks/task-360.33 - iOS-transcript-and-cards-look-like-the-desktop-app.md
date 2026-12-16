---
id: TASK-360.33
title: iOS transcript and cards look like the desktop app
status: To Do
assignee: []
created_date: '2026-12-16T23:32:45Z'
labels:
  - ios
  - remote
  - ui
dependencies:
  - TASK-360.31
parent_task_id: TASK-360
priority: high
type: enhancement
ordinal: 547000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The phone's transcript and cards should follow the desktop's look: message styling, markdown (TASK-360.19 already renders blocks), tool call rows and their folding, question records, and timestamps or grouping where the desktop has them. Cards follow TASK-417's inline model: content in the transcript, and the card above the composer holds only the answer controls. See `apps/desktop/src/features/conversation`; the iOS views are MessageView, ToolGroupView, QuestionView, CardBar and ReplyView in `apps/ios/Pi/Views`.

Part of the iOS polish the user asked for on 2026-12-17 ("Please make this goooooooood"). The user split TASK-360.31 into three parts on 2026-12-17: TASK-360.31 builds the shared theme (the desktop's colours, type, spacing and icons mapped to SwiftUI), the layout fixes, the thread list as the desktop sidebar, and the Back fix. This task builds on that theme. The desktop app is the reference, mapped to native SwiftUI, with no web view. Client logic stays in the Rust core (`crates/pi-remote-core`); add view-model fields there only where a screen needs data the core does not expose. The iOS guardrails of TASK-360.20 apply. Verify with UI tests against the demo host, and with simulator screenshots next to the matching desktop screen, shown to the user on the approval cards.

This task and its sibling part run at the same time after TASK-360.31 merges. Both touch the thread screen (`apps/ios/Pi/Views/ThreadScreen.swift`), so keep edits there small and merge `jk` in when the sibling lands. TASK-360.11 (new threads from the phone) waits on both.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.19, TASK-360.26, TASK-360.31, TASK-360.32, TASK-360.11, TASK-417
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The transcript follows the desktop's look: message styling, markdown, folded tool calls and question records
- [ ] #2 Cards follow the desktop's look, with content in the transcript and only the answer controls in the card above the composer
- [ ] #3 UI tests against the demo host cover both criteria above, and simulator screenshots of the transcript and each card kind are shown next to the matching desktop screens for the user's approval
<!-- AC:END -->
