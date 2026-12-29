---
id: TASK-470.12
title: >-
  A reopened thread on a virtual router model keeps the router instead of
  switching to the last real model that answered
status: To Do
assignee: []
created_date: '2026-12-27T13:49:16Z'
labels:
  - providers
  - billing
dependencies: []
parent_task_id: TASK-470
priority: medium
type: bug
ordinal: 725000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Caused by a review fix round 2 change in PR #280 (TASK-470.3, change plan-and-api-key-credentials, R2.3). openSession now passes the thread's saved model as resolveInitialModel, taken from deriveSessionConfig. deriveSessionConfig prefers the last physical reply's model over a still-registered virtual model. So after reopening a thread that used a virtual router model (for example router/auto), the next send goes straight to the last physical model (for example anthropic/claude-haiku-4-5) and skips the router, although the user never changed the model. Plan and API key threads on normal models are not affected.

Reviewer's repro (pi's own code, `node --input-type=module`): for the same session branch, pi's getBranchSelection with buildSessionContext selects router/auto, while the driver's deriveSessionConfig selects anthropic/claude-haiku-4-5.

Where: packages/pi-sdk-driver/src/session-supervisor.ts around line 2762 (openSession, resolveInitialModel) and deriveSessionConfig.

Keep the R2.3 guarantee: a reopened plan thread whose sign-in is gone must not switch to pi's default model (for example OpenAI on a saved key); it refuses with the plan sign-in message.

Related tasks: TASK-470.3.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A thread on a registered virtual model, reopened after a physical reply, sends its next prompt through the virtual model, proven by a test
- [ ] #2 A reopened Anthropic plan thread without a plan sign-in still refuses with the plan message and does not switch to the default model
<!-- AC:END -->
