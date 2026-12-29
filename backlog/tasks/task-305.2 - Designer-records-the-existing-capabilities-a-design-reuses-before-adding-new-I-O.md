---
id: TASK-305.2
title: >-
  Designer records the existing capabilities a design reuses before adding new
  I/O
status: To Do
assignee: []
created_date: '2026-12-10T13:05:35Z'
updated_date: '2026-12-29T21:50:00Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: high
type: enhancement
ordinal: 322000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
In "Recap on merge and archive cards" (PR #73) the first design had the lifecycle plugin call `gh pr view` to show pull request facts on the merge and archive cards. The app already tracked each task's pull requests (TASK-244.1, `apps/desktop/electron/pull-requests/pull-request-owner.ts`), and the plugin and app already talked over pi's event bus (`pi.events`, used for archive and task-done). Nobody looked. The new fetch at card time caused 4 of the 6 code bugs found in review (races with the background readiness check), and two fix rounds. The final design just reused the app's records over the bus.

The lead's own recommended discuss option ("plugin adds facts") started this path, so the lead's discuss options need the same check.

## Direction
- designer.md: before choosing a design, search the repository for what already provides the data or behaviour needed (owners, services, event channels, tools). In a Spec task, write an "Existing capabilities" section in design.md: what was found, and why each is or is not reused. In a Plan task, the same as a short part of Context.
- Prefer designs that add no new I/O or concurrency at a decision point (for example a fetch right before a card). If one is needed, say why in design.md.
- lead.md Discuss: options that add a new data source name what already exists.
- The design gate's independent check: a Spec design without the section fails.

Must stay generic: the rule is about the repository the task runs in, not pi-gui.

Related: TASK-172 (smallest viable change).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 designer.md tells the designer to search for existing capabilities and record them before designing
- [ ] #2 A Spec design.md without an Existing capabilities section fails the design gate's independent check
- [ ] #3 lead.md Discuss tells the lead to name existing capabilities in options that add a data source
- [ ] #4 designer.md says new I/O or concurrency at a decision point needs a stated reason
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-29: attempt stopped in discuss, nothing built. The user narrowed TASK-305 to TASK-305.14, 305.16, 305.18 and 305.19, so this subtask is dropped for now.

Lifecycle task "Designer records existing capabilities" was dropped: The user narrowed epic TASK-305 to TASK-305.14, 305.16, 305.18 and 305.19, so TASK-305.2 is dropped for now. Stopped in discuss; nothing was built and no pull request was opened.
<!-- SECTION:NOTES:END -->
