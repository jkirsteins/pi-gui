---
id: TASK-237
title: >-
  Make lifecycle task state a real write boundary that agents cannot change
  through bash
status: To Do
assignee: []
created_date: '2026-12-07T21:45:36Z'
labels:
  - lifecycle
  - plugin
  - security
dependencies: []
priority: medium
type: bug
ordinal: 244000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle plugin keeps task state (stage, approved spec/plan fingerprints, and since PR #54 the task kind Spec/Plan) in state.json in the task folder. The edit guard only blocks the edit and write tools; an agent can still write the file with bash (redirects, sed -i, node -e). So "only the human can approve a design" and "only the human can switch the task kind" are enforced by prompts, not by a boundary. Found by the PR #54 (plan-tasks) review; it was there before that PR for every field in state.json.

Direction: keep human-approved facts where agent tools cannot write them, for example in the app's own store keyed by worktree, or signed with a key the agent processes never see, and have the plugin refuse state it cannot verify.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Writing the task state file through bash cannot change a task's stage, approvals or kind as the plugin sees them
- [ ] #2 A check fails when task state changed outside the plugin is accepted
<!-- AC:END -->
