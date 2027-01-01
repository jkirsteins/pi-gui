---
id: TASK-470.10
title: >-
  Existing threads and settings on claude-bridge models move to the matching
  Anthropic plan choice
status: To Do
assignee: []
created_date: '2026-12-24T07:13:18Z'
updated_date: '2026-12-31T10:54:08Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.4
  - TASK-470.9
  - TASK-470.20
parent_task_id: TASK-470
priority: high
type: task
ordinal: 633000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: saved threads, the default model and the lifecycle state on users' machines name claude-bridge models. After the bridge is gone they must keep working without the user re-picking models or losing history.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On upgrade, the default model and every saved thread on a claude-bridge model switch to the same Anthropic model on the plan, with effort kept
- [ ] #2 Thread history is unchanged
- [ ] #3 A test covers a profile with claude-bridge threads and settings before and after migration
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Waits on TASK-470.20: the user decides which Claude plan sign-in stays before the bridge is removed (found by TASK-442.1, 2026-12-31).
<!-- SECTION:NOTES:END -->
