---
id: TASK-470.15
title: >-
  Prove that "Sign in with ChatGPT" on the openai provider bills to the plan,
  then offer it as OpenAI - Plan
status: To Do
assignee: []
created_date: '2026-12-28T20:54:55Z'
updated_date: '2026-12-28T21:00:04Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.4
parent_task_id: TASK-470
priority: medium
type: spike
ordinal: 747000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in TASK-470.4 (change model-picker-billing-type) the picker's "OpenAI - Plan" group uses only the ChatGPT Plus/Pro sign-in (provider openai-codex). TASK-470.1 proved plan billing only for that sign-in. pi's provider openai also takes a "Sign in with ChatGPT" OAuth sign-in, and its billing is unproven. The workflow lead decided (2026-12-28): "Never use it for OpenAI - Plan ... Showing \"Plan\" for a sign-in whose billing is unproven breaks the epic's rule". So a user with only "Sign in with ChatGPT" sees no OpenAI plan models.

Work: run the plan billing proof (pnpm proof:plan-billing, scripts/plan-billing.mjs) against the openai provider with a "Sign in with ChatGPT" OAuth sign-in and record which headers it reports. If it reports plan billing, offer it as OpenAI - Plan when there is no ChatGPT Plus/Pro sign-in, without duplicate lines.

Related tasks: TASK-470.1, TASK-470.4, TASK-470.5.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The plan billing proof records whether a "Sign in with ChatGPT" request on the openai provider reports plan billing
- [ ] #2 If it does, OpenAI - Plan uses that sign-in when there is no ChatGPT Plus/Pro sign-in, proven by a test
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-28T20:56:57Z

---

Duplicate of TASK-470.14 (created twice after a backlog timeout).

---

created: 2026-12-28T21:00:04Z

---

Duplicate of TASK-470.14 (created twice after a backlog timeout).

---
<!-- COMMENTS:END -->
