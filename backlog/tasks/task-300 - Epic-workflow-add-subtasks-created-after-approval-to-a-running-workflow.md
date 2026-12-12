---
id: TASK-300
title: 'Epic workflow: add subtasks created after approval to a running workflow'
status: Done
assignee: []
created_date: '2026-12-10T10:05:34Z'
updated_date: '2026-12-12T22:48:05Z'
labels:
  - orchestration
  - desktop
dependencies: []
references:
  - apps/desktop/electron/workflows/app-store-workflows.ts
  - openspec/specs/epic-workflow/spec.md
priority: medium
type: feature
ordinal: 312000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-10 running TASK-281 as an epic workflow. The spike subtask TASK-276 filed four fix tasks as new subtasks of TASK-281 (TASK-281.1 to 281.4). The workflow's node list is fixed when the plan is approved, so they are not in the workflow and never start. update_epic_plan can drop nodes, mark failed ones satisfied and change edges, but cannot add a node, and a workflow thread cannot propose a second plan.

Spikes are expected to file follow-ups, and the epic TASK-281 even requires "each new large source of lag has its own task linked here". So a running workflow needs a way to take in new subtasks.

Direction: let update_epic_plan add subtasks of the parent that are not in the workflow yet (with their edges), approved on the same kind of card; or have the runner offer new subtasks it finds on the board.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A subtask created under the parent after approval can be added to the running workflow with its edges, after the user approves on a card
- [ ] #2 An added subtask starts like any other once its dependencies are merged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: epic-workflow-add-subtasks. Scope (user-chosen smallest fix): update_epic_plan gets an `add` list so the existing TASK-281 workflow thread can take in TASK-281.1-281.4 after one card approval. No runner auto-notice, no board button.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #117: https://github.com/jkirsteins/pi-gui/pull/117
<!-- SECTION:FINAL_SUMMARY:END -->
