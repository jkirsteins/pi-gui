---
id: TASK-305.16
title: >-
  Lifecycle capability specs describe behaviour only; scenario checks live in
  the change's tasks.md
status: Done
assignee: []
created_date: '2026-12-13T18:31:47Z'
updated_date: '2026-12-29T22:32:08Z'
labels:
  - lifecycle
dependencies:
  - TASK-305.15
parent_task_id: TASK-305
priority: medium
type: enhancement
ordinal: 439000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
A capability spec describes how the system should behave. Today every scenario also carries "- **Verified by:** `<command>`" (prompts/always.md rule 2, designer.md, the design gate in src/gates.ts, src/spec.ts parser, gate-agent checklist, approval card in src/ask.ts). That puts test commands, test file names and internal names into specs that merge into openspec/specs. OpenSpec's own docs say to avoid "detailed execution plans (those belong in design.md or tasks.md)" in specs. Spec Kit and Kiro keep test tasks in the plan or tasks file too. The user decided (2026-12-13) that scenarios are the source of truth for behaviour, and that tests live in the implementation plan and the code. Automated checks stay, and the gates still run them.

## Decisions
- Delta specs carry no Verified by lines. The change's tasks.md has a section that maps each scenario (exact key: capability, requirement, scenario name) to its check command.
- Gates (design, PR, merge, contract amendments) read the commands from that mapping. The design gate rejects missing, duplicate and orphan mappings.
- The approval card shows the mappings, and the mapping is protected against edits after approval like the specs are (fingerprint, approved copy, amendment inputs). Task checkboxes and review fix rounds in tasks.md must not count as edits.
- Archived-change lookup keeps working.
- plugins/lifecycle/bin/check-specs.mjs (runs Verified by lines under openspec/specs; never wired into CI, see TASK-38) and its spec-checks capability are removed.
- Verified by lines already in openspec/specs stay as they are and are ignored.

Waits on TASK-305.15: it touches the same prompts, design gate and approval card.

Related tasks: TASK-305 (parent epic), TASK-38 (archived: CI never ran check-specs).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The design gate passes a change whose delta specs have no Verified by lines and whose tasks.md maps every scenario to a command
- [ ] #2 The design gate fails on a missing, duplicate or orphan scenario mapping
- [ ] #3 The PR and merge gates run the mapped commands, and the approval card shows them
- [ ] #4 Editing a mapped command after approval is detected like editing an approved spec; checking off tasks is not
- [ ] #5 check-specs.mjs and the spec-checks capability are removed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: move-scenario-checks-to-tasks. Scope widened by the user (2026-12-17): also delete every existing Verified by line in openspec/specs.

2026-12-17: TASK-431.1 (change record-worker-check-runs) adds a worker tool run_check that accepts only the task's scenario check commands (plus suites in openspec/lifecycle.json), read through the same reader the gates use. When this task moves the commands to tasks.md, run_check must read them from there too. Expect a small merge conflict in the gate code (src/gates.ts, src/spec.ts) with whichever lands second.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #185 merged into jk. Lifecycle gates read scenario check commands from a `## Scenario checks` section in each change's tasks.md. Every Verified by line was removed from openspec/specs, and check-specs.mjs and the spec-checks capability were removed. There is no fallback for old-format changes: rebuild the app after the in-flight Spec tasks finish.
<!-- SECTION:FINAL_SUMMARY:END -->
