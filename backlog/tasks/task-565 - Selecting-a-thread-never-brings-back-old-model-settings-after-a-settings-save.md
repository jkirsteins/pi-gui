---
id: TASK-565
title: Selecting a thread never brings back old model settings after a settings save
status: To Do
assignee: []
created_date: '2026-12-31T11:42:33Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/335
priority: low
type: bug
ordinal: 804000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: with separate model settings per project, the desktop can show the old default model again after the user saved a new one. It can happen when the user selects a thread of a project whose models are not loaded yet and model settings are saved while that load runs. The old value stays until the next refresh. The user could then start work on the wrong model without noticing.

State: found by reading the code (the selection path in apps/desktop/electron/application/app-store.ts, hydrateSelectedSessionAfterSelection). Not reproduced. Reproduce it first; close the task if it cannot happen.

Context: pull request #335 (OpenSpec change phone-model-list-loads) handles the same fault in loadWorkspaceRuntime, which the phone and the New thread, Settings, Skills and Extensions screens use. Its review reproduced that one with a script. The thread selection path was left out because the phone's model requests do not use it. Decision 4 in that change's design.md describes the fault.

Found by an agent, not reported by the user.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test selects a thread of a project that is not loaded, saves new model settings during the load, and fails on the code before the fix
- [ ] #2 After the load ends, the desktop shows the newly saved model settings
<!-- AC:END -->
