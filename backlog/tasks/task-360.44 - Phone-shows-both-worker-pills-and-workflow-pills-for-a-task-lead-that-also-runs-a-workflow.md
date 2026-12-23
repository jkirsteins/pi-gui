---
id: TASK-360.44
title: >-
  Phone shows both worker pills and workflow pills for a task lead that also
  runs a workflow
status: Done
assignee: []
created_date: '2026-12-18T03:05:58Z'
updated_date: '2026-12-18T08:01:31Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-360.39
parent_task_id: TASK-360
priority: low
type: enhancement
ordinal: 584000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.39 designer on 2026-12-18 (draft PR #190, the phone mirrors TASK-228's worker pills). An epic's subtask lead can start a workflow of its own, so one thread can have both:
- worker pills: Lead, Designer, Implementer, Reviewer, PR Babysitter and helpers;
- workflow pills: Workflow, then its own subtask leads, which the user chose on 2026-12-17 to show as pills instead of a nesting list.

TASK-360.39's approved design shows only the workflow pills in that case, so that lead's own workers cannot be reached on the phone. The user asked to start this work in its own thread. Decide how the phone shows both (for example one horizontally scrolling row: workflow pills, then worker pills, with a divider), and build it. The pill row is a single line that scrolls sideways, with a fade at a cut edge, the selected pill scrolled into view, and a needs-you dot at an edge that hides a pill needing the user (user decision, 2026-12-17).

Not part of the running epic workflow. Builds on TASK-360.39's pill code, so build after PR #190 merges into `jk`.

Test rule: focused cargo and desktop unit tests, plus at most one focused UI test on the reused simulator (`ios.mjs test --only ...`). Never the full UI or end-to-end suites.

Related tasks: TASK-360.39, TASK-228, TASK-228.1, TASK-360.42
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A thread that is both a task lead and a workflow shows its workflow pills and its worker pills on the phone, and every one of them opens its thread
- [ ] #2 The pill row stays a single horizontally scrolling line with the existing fade, scroll-into-view and edge needs-you behaviour
- [ ] #3 Focused cargo tests and at most one focused UI test on the reused simulator cover both criteria
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: phone-lead-and-workflow-pills. User decision 2026-12-18: keep the dual role possible; one row with Lead, workers, helpers, then subtask lead pills; the thread shown once as Lead; no divider.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #193: https://github.com/jkirsteins/pi-gui/pull/193
<!-- SECTION:FINAL_SUMMARY:END -->
