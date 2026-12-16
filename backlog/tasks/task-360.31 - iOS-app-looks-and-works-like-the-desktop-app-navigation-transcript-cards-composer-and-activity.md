---
id: TASK-360.31
title: >-
  iOS app looks and works like the desktop app: navigation, transcript, cards,
  composer and activity
status: To Do
assignee: []
created_date: '2026-12-16T23:30:18Z'
labels:
  - ios
  - remote
  - ui
dependencies:
  - TASK-360.26
parent_task_id: TASK-360
priority: high
type: enhancement
ordinal: 545000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked on 2026-12-17 for an immediate, thorough layout and polish pass on the iOS companion app (PadPi), in their words: "Please make this goooooooood". The app works, but it looks like a walking skeleton. Items overlap (for example the Back button and the navigation title), and it does not feel like pi-gui. The desktop app is the reference. The phone should feel like the same product on a small screen.

What the user named:
- **Layout bugs:** no overlapping or clipped items anywhere, such as the Back button over the navigation title. Respect safe areas, the keyboard, Dynamic Type, and light and dark mode.
- **Main navigation matches the desktop sidebar:** projects and their threads, grouped and ordered as the sidebar does it, with the same status, lifecycle stage badge, needs-you mark, running indicator and naming. See `apps/desktop/src/features/threads`, the sidebar.
- **Transcript matches the desktop transcript:** message styling, assistant markdown (TASK-360.19 already renders blocks), tool call rows and their folding, question records, and timestamps or grouping where the desktop has them. See `apps/desktop/src/features/conversation`.
- **Cards match the desktop cards:** questions, quick answers, approvals with their tabs, amendment and merge cards. The inline question model of TASK-417 applies: content in the transcript, and the card above the composer holds only the answer controls.
- **Composer matches the desktop composer:** the same look and behaviour where it fits a phone. That covers a multi-line field, Send, steer or queue while a thread runs, Stop, and the disabled and stale states.
- **Activity indicators:** a thread is running, a reply is streaming, a command or answer is being sent, older pages are loading, and the connection state. Nothing should look frozen.
- **"etc.":** the user expects a general pass to the desktop's quality. Use the desktop's colours, type scale, spacing, icons and theme tokens (`apps/desktop/src/styles`, `apps/desktop/src/ui`) as the source, mapped to native SwiftUI. Do not use a web view.

Current iOS views: `apps/ios/Pi/Views` (RootView, ThreadListView, ThreadScreen, MessageView, ToolGroupView, QuestionView, CardBar, ComposerBar, ReplyView, BannerBar, PairView, ScannerSheet).

Constraints:
- **Logic in Rust:** client logic stays in the Rust core (`crates/pi-remote-core`). This task is SwiftUI work, plus view-model fields in the core only where the screen needs data the core does not expose yet.
- **Guardrails:** the iOS guardrails of TASK-360.20 apply.
- **TASK-360.27:** fold it in. Back in a thread screen must return to the thread list, and the UI tests should use Back again instead of the edge-swipe helper.
- **Collision:** TASK-360.10 (TestFlight) is in build and also touches the iOS app (icon, privacy manifest, a pairing screen crash fix). Merge `jk` in once it merges.
- **Size:** this is broad. The lead should plan a split before build if it does not fit one reviewable pull request, for example navigation and composer first, then transcript and cards. It should tell the workflow thread, so the parts can be added to the plan.
- **Verification:** UI tests against the demo host, plus simulator screenshots of each main screen next to the matching desktop screen. Show them to the user on the approval cards.

Order: it starts at once, and TASK-360.11 (new threads from the phone) waits on it, so later iOS work builds on the polished app. The iPad layout (TASK-360.28) comes after.

Related tasks: TASK-360.8, TASK-360.10, TASK-360.11, TASK-360.19, TASK-360.26, TASK-360.27, TASK-360.28, TASK-417
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No screen of the app shows overlapping or clipped elements (for example the Back button and the navigation title), on the smallest and largest supported iPhone, in light and dark mode and at a large Dynamic Type size
- [ ] #2 The thread list mirrors the desktop sidebar: the same project grouping and order, thread titles, status, stage badge, needs-you mark and running indicator
- [ ] #3 The transcript and cards follow the desktop's look: message styling, markdown, folded tool calls, question records and the answer-only card above the composer
- [ ] #4 The composer matches the desktop composer's look and behaviour where it fits the phone: multi-line text, Send, steer or queue while running, Stop, and disabled or stale states
- [ ] #5 Activity is always visible: a running thread, a streaming reply, a sending command or answer, loading of older pages, and the connection state
- [ ] #6 Tapping Back in a thread screen returns to the thread list, and the UI tests use it (folds in TASK-360.27)
- [ ] #7 UI tests against the demo host cover every criterion above, and simulator screenshots of each main screen are shown next to the matching desktop screen for the user's approval
<!-- AC:END -->
