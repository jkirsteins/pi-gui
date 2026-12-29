---
id: TASK-526
title: >-
  New thread: choose the process (Lifecycle or Freeform) separately from the
  location (Local or Worktree)
status: Done
assignee: []
created_date: '2026-12-28T15:51:25Z'
updated_date: '2026-12-28T23:27:10Z'
labels:
  - lifecycle
  - new-thread
  - phone
dependencies: []
priority: high
ordinal: 736000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today the location decides the process. In a project with OpenSpec and the lifecycle on, a Worktree thread always becomes a lifecycle task lead (Spec or Plan, with designer, approval, gates, PR and review). A Local thread (primary checkout) gets `plugins/lifecycle/prompts/passive.md`, which says "Do not change the repository's code from this thread". So the only light option refuses to edit code, and the only way to edit code is the full workflow. The user wants a light way to get work done, on the desktop and especially from the phone.

Proposal from the user: make two separate choices on New thread.
- Location: Local (primary checkout) or Worktree.
- Process: Lifecycle (Spec or Plan, as today) or Freeform. In a Freeform thread the agent edits code directly and decides on its own whether to start child threads. It has no roles, stages or gates.

Current code:
- The prompt is chosen in `plugins/lifecycle/extensions/lifecycle.ts` (around line 1274): not a task worktree + `openspec/config.yaml` -> `passive`; task worktree -> lifecycle role.
- Desktop choice: `showsTaskKindChoice` in `apps/desktop/contracts/new-thread.ts`, used by `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`. The task kind is passed with the extension flag `pi-gui-task-kind`.
- Phone: `apps/ios/Pi/Views/NewThreadSheet.swift` (Kind picker shown only for Worktree + `offers_task_kind`), `apps/desktop/electron/remote/phone-start.ts` and `phone-projection.ts` (`offers_task_kind`).
- Specs to update: `openspec/specs/new-thread-task-kind/spec.md`, `openspec/specs/start-thread-tool/spec.md`, and the lifecycle role-instructions specs.

Open questions for the design:
- Should Lifecycle stay Worktree only? The lifecycle needs a branch and a PR, so probably yes. Then Local implies Freeform.
- Should a Freeform thread in a worktree push and open a PR, or leave that to the user?
- Freeform in the primary checkout can clash with other agents editing the same files. Should the thread be warned about that?
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop New thread screen offers a Process choice (Lifecycle or Freeform) next to the Local/Worktree choice in projects with the lifecycle on; Spec/Plan shows only under Lifecycle
- [ ] #2 The phone New thread sheet offers the same Process choice, and the desktop checks the phone's choice with the same rule
- [ ] #3 A Freeform thread gets no lifecycle role, stage or gate, and its instructions allow code changes and leave child threads to the agent
- [ ] #4 A Local thread no longer gets the instruction that forbids code changes when Freeform is chosen
- [ ] #5 Specs for the new-thread task kind and start_thread are updated to the new choice
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: freeform-threads. Scope confirmed by the user: Lifecycle or Freeform, Spec/Plan removed (Lifecycle = today's Spec). TASK-525 is an exact duplicate, to close when this merges.

Closed as duplicates: TASK-525
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #293: https://github.com/jkirsteins/pi-gui/pull/293
<!-- SECTION:FINAL_SUMMARY:END -->
