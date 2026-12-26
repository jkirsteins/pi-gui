---
id: TASK-490
title: >-
  Notify on Mac and phone when a task's pull request is merged without the
  user's approval
status: Done
assignee: []
created_date: '2026-12-26T08:30:59Z'
updated_date: '2026-12-26T09:41:53Z'
labels:
  - lead-decisions
  - notifications
  - ios
dependencies: []
priority: medium
type: feature
ordinal: 679000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since PR #256 (Lead autonomous decisions), a task lead whose Merge decision is "Lead decides", and an epic workflow subtask lead on its standing approval, merge a safe pull request with no card. The user then never hears that anything was merged. Today notifications (and phone pushes, which follow the desktop rules exactly) fire only when the user must act: cards, error notices, failed runs.

Decisions by the user (2026-12-26):
- Notify only for merges the user did not approve themselves: lead-decided merges and workflow subtask merges. A merge the user approved on the merge card, by a merge-approved message, or by typing "merge" sends no merge notice.
- Show it on the Mac and on the phone, keeping the rule that phone pushes follow the desktop rules. Always on, no settings toggle.
- The notice says concisely what was merged (task name, PR number, base branch, short summary). On the phone it uses the existing encrypted (sealed) notice path, so the relay still only sees the generic text.
- An inbox of notable events is out of scope (separate task).

Related tasks: TASK-360.12 (phone pushes), TASK-484 (autonomous merge decision entry wording), TASK-437.4 (closed leads archived automatically).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A merge made without the user's approval (lead-decided or workflow subtask) shows one Mac notification and one phone push saying what was merged
- [ ] #2 A merge the user approved sends no merge notice
- [ ] #3 The relay still only sees generic text; the phone shows the merge text from the sealed notice
- [ ] #4 Clicking or tapping the notice opens the task's lead thread
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: merge-notifications. Follow-up inbox: TASK-491.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #266. A merge the user did not approve (lead-decided, or by a workflow subtask lead) is announced once per pull request, with the same text on the Mac and the phone. The first Done card carries the merge line and always notifies; with no card, a standalone pi-gui:merge-notice goes out. The text is capped at 240 characters, and the notice stays once across restarts and concurrent leads. The relay still sees only generic text.
<!-- SECTION:FINAL_SUMMARY:END -->
