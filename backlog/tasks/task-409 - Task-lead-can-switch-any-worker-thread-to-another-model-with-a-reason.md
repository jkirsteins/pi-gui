---
id: TASK-409
title: Task lead can switch any worker thread to another model, with a reason
status: Done
assignee: []
created_date: '2026-12-16T09:25:36Z'
updated_date: '2026-12-17T04:37:10Z'
labels:
  - lifecycle
dependencies: []
priority: high
type: feature
ordinal: 500000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The lifecycle plugin sets each worker's model once, from the role table, when the worker gets its role. The lead has no way to change it. When a worker's model keeps failing, the task is stuck: for example the reviewer on openai-codex/gpt-6.2-sol was stopped twice by OpenAI's content filter ("flagged for possible cybersecurity risk") while reviewing a pull request about the Mermaid sanitizer. The existing reviewer fallback only applies when the model cannot be set at all, not when runs fail later. Today only the user can rescue it, by switching the model by hand in the worker thread.

Decision (user): the escape hatch is broad on purpose. The lead may switch any of its workers (designer, implementer, reviewer, PR babysitter) to any model, at any time, as it sees fit, with a reason. A narrower design (only fallback models, or a per-role allow-list) was rejected because it could itself need rescuing later. Trade-offs accepted: the lead could move the reviewer off its independent vendor or raise cost; visibility (reason shown, user told) is the guard instead.

Not changing: the role table and its default models, how a new worker gets its first model, the existing reviewer fallback when its model cannot be set, and the lead's own model.

OpenSpec change: lead-switches-worker-models.

Related tasks: TASK-228 (role tabs and one human entry point per piece of work), TASK-85 (never let a task lead go idle silently).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The lead can switch one of its worker threads to a named model with a reason, at any stage and at any time
- [ ] #2 The worker runs on the new model from its next turn and keeps its role, task and effort
- [ ] #3 The worker thread shows a visible note with the old model, the new model and the reason
- [ ] #4 A switch to an unknown or unusable model is refused with a clear error and leaves the worker's model unchanged
- [ ] #5 A switch without a reason, by a thread that is not the lead, or to a thread that is not one of the lead's workers is refused
- [ ] #6 The lead's instructions say it may switch workers and must tell the user in its thread and in the merge recap; the reviewer's report names the model it ran on when it is not its usual one
- [ ] #7 Automated tests cover each criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: lead-switches-worker-models (Spec task). Decisions: any worker, any model, any time, with a reason; the user confirms each switch on a card in the lead thread before it happens.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #175: https://github.com/jkirsteins/pi-gui/pull/175
<!-- SECTION:FINAL_SUMMARY:END -->
