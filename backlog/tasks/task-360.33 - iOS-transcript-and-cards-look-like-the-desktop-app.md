---
id: TASK-360.33
title: iOS transcript and cards look like the desktop app
status: Done
assignee: []
created_date: '2026-12-16T23:32:45Z'
updated_date: '2026-12-17T20:45:40Z'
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
- [ ] #3 The app builds and the iOS guardrails pass (`pnpm check:ios`); the user checks the result on the TestFlight build that every push to `jk` produces. No simulator UI tests, end-to-end runs or screenshot checks
- [ ] #4 Images render in the phone transcript as they do on the desktop: markdown images in assistant text and image attachments in user messages, loaded with a placeholder while loading and a clear fallback when an image cannot be shown
- [ ] #5 Mermaid diagrams render as diagrams in the phone transcript, as the desktop does, with a readable fallback to the source when a diagram cannot be rendered
- [ ] #6 The card above the composer looks the same as the desktop's card row inside the composer box (rounded inset bar with its title, open chevron and dismiss x), and its answer controls match the desktop
- [ ] #7 Every tappable control in the transcript and cards (tool-call folds, card options, chevrons, dismiss) uses the shared 44-by-44-point minimum touch size from the theme
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added by the user on 2026-12-17: the iOS polish must make image rendering and Mermaid rendering work. Today the core turns markdown images into plain text (`crates/pi-remote-core/src/markdown.rs`, TASK-360.19), and Mermaid fences show as code. Desktop references: `apps/desktop/src/features/conversation/mermaid-block.tsx`, `mermaid-fences.ts`, `message-markdown.tsx`, `image-attachment-thumb.tsx`, `timeline-item.tsx`.

Open design points for the designer to settle with the user:
- **Image bytes:** images on the desktop's disk, and pasted attachments, are not reachable from the phone. The desktop must send them over the encrypted channel, which has a 64 KB message limit, so they come in pages like transcript and card sections. Remote http(s) images could be fetched by the phone directly, which reveals the phone's IP address to that host. Decide whether to proxy them through the desktop.
- **Mermaid on iOS:** there is no native Mermaid renderer. Options: a sandboxed offline WKWebView with a bundled mermaid.js per diagram (an exception to the 'no web view' rule, for diagrams only); the desktop renders the diagram to SVG or PNG and sends the image; or a Rust renderer, if one is mature enough. Spike before choosing.
- **Size:** this may push the task past one reviewable pull request. If so, split images and Mermaid into their own subtask, and tell the workflow thread before building.

Added by the user on 2026-12-17: 'I want the text entry/card form to be the same looking as in the electron app, AND I want the touch targets to be appropriately sized for phone'. The user's reference (desktop composer, dark): one rounded framed box with a light border. Inside it, at the top, the card row as a rounded inset bar (e.g. 'Stage: Build' with a chevron to open and an x to dismiss). Below it the multi-line text field with the placeholder 'Ask pi to inspect the repo, run a fix, or continue the current thread...'. At the bottom, a row of rounded chips (model 'claude-bridge:claude-opus-5-5', effort 'medium'), a small spinner while running, and on the right a '+' button and a square rounded Send button with an up arrow. The composer box itself is TASK-360.32; this task owns the card row and its answer controls inside it.

Decided by the user on 2026-12-17, for every future task in this epic: no end-to-end tests. Scenario checks are only focused tests on what the task changed: cargo tests, desktop unit tests, and Workers-runtime tests for the relay. No Electron e2e runs, no iOS simulator UI tests, no real-desktop or live-relay runs, and no screenshot checks. iOS visual work is checked by the user on the TestFlight build that every push to `jk` produces. If an existing e2e test fails, it is handled separately, not inside the task. Leads decline any design that needs an e2e check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #191: https://github.com/jkirsteins/pi-gui/pull/191
<!-- SECTION:FINAL_SUMMARY:END -->
