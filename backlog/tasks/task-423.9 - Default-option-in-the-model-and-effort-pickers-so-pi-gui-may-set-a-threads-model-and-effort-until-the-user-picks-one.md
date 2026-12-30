---
id: TASK-423.9
title: >-
  "Default" option in the model and effort pickers, so pi-gui may set a thread's
  model and effort until the user picks one
status: Done
assignee: []
created_date: '2026-12-16T23:25:26Z'
updated_date: '2026-12-29T20:53:46Z'
labels:
  - cost-optimization
  - lifecycle
dependencies:
  - TASK-423.2
references:
  - https://github.com/jkirsteins/pi-gui/pull/309
parent_task_id: TASK-423
priority: medium
type: feature
ordinal: 544000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423 (read it for the measurements and sources). Asked for by the user during TASK-423.2.

Wanted: the model picker and the effort picker offer "Default" as an option of their own, instead of showing the default model or effort. While a thread is on "Default", pi-gui may set and change its model and effort (for example the lifecycle role table's lead entry, or the switch to high effort when an epic plan is approved). Once the user picks a real model or effort, pi-gui leaves that picker's value alone. Each picker counts on its own.

Today:
- The New thread composer shows the default model and effort. pi-gui records a pick only when the user touches a picker, with the flags `pi-gui-model-picked` and `pi-gui-effort-picked` (added by TASK-423.7, merged). An untouched picker uses the role table's lead entry, even when "Default reasoning effort for new threads" or the default model setting has a value.
- After a thread starts, pi-gui does not record whether the user changed model or effort in the thread's own picker. So TASK-423.2 raises a workflow thread to high effort once, at plan approval, unless the user picked an effort in New thread, and never sets it back.

Scope: the New thread composer pickers and the in-thread pickers (UI), how the picked state is set and saved per thread, and replacing the touched-picker rule in one place for every lead (TASK-423.7) and the workflow switch to high (TASK-423.2). Decide in design what the settings "Default reasoning effort for new threads" and the default model mean once "Default" exists.

Waits on TASK-423.2, which ships with the touched-picker rule.

Related tasks: TASK-423.7, TASK-423.2, TASK-181 (per-role model and effort override in Settings).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The New thread composer and the in-thread pickers offer a Default option for model and for effort
- [x] #2 A thread whose picker is on Default gets the model or effort pi-gui sets, including the lifecycle lead entry and the workflow switch to high
- [x] #3 After the user picks a real model or effort in either picker, pi-gui never changes that value
- [x] #4 The picked state survives an app restart
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: picker-default-option

User decision 2026-12-29: on Default the button shows only "Default"; the real value shows on the Default line in the open list. No sidebar change.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #309 (merge commit 79efa467f).

- The model and effort pickers have a Default line, on New thread and in a running thread. On Default the button reads only "Default"; in a running thread the open list also shows the value in use.
- Every user pick in a running thread is recorded (picker, /model, /thinking, command palette, phone), saved per thread, and survives a restart.
- The lifecycle plugin sets a lead's model or effort only while that picker is on Default, at the lead start and at the raise to high when an epic plan is approved.
- Choosing Default in a running thread sets what pi-gui would use now. For a thread with no role this is the default model and "Default reasoning effort for new threads" settings.

Checks: all 16 scenarios of the change passed locally with jk at 403739a7c merged in. All CI checks passed on the merged head e84abc85d.

Known limits, already on jk before this change: TASK-549 (messages sent during a model or effort change) and TASK-552 (a model picked while a thread is still reopening is put back).
<!-- SECTION:FINAL_SUMMARY:END -->
