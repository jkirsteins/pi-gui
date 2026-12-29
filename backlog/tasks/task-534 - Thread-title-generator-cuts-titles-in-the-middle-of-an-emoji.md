---
id: TASK-534
title: Thread title generator cuts titles in the middle of an emoji
status: To Do
assignee: []
created_date: '2026-12-29T01:30:54Z'
labels:
  - desktop
  - ios
  - bug
dependencies: []
priority: low
type: bug
ordinal: 750000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found in TASK-473.25 (PR #298, epic TASK-473). packages/pi-sdk-driver/src/thread-title-generator.ts (line 63) cuts generated titles at 33 UTF-16 units. An emoji takes two units, so the cut can split it, and the window shows a broken character at the end of the title. The JSON sent to the phone may also carry the broken half and could be refused there (not tested). In TASK-473.25 such a title also emptied the thread list's lookup tree in the Rust core; that part is fixed there (titles no longer go to the core, bad input throws).
Scope: cut titles on whole characters (grapheme or at least code point boundaries), and check that the phone handles a title with an emoji at the cut. Related tasks: TASK-473.25.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A generated title never ends in half an emoji, shown by a test with an emoji at the cut
- [ ] #2 A test proves the phone accepts and shows such a title
<!-- AC:END -->
