---
id: TASK-470.11
title: Stop bundling the Claude bridge
status: To Do
assignee: []
created_date: '2026-12-24T07:13:22Z'
updated_date: '2026-12-31T10:54:09Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.9
  - TASK-470.10
  - TASK-470.8
  - TASK-470.7
  - TASK-470.20
parent_task_id: TASK-470
priority: high
type: chore
ordinal: 634000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: once roles, threads and limits run in-house, the bundled pi-claude-bridge, its pnpm patch, its Settings > Extensions switch and the claude CLI sign-in check are dead weight and a source of bridge-only failures.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The packaged app no longer contains pi-claude-bridge or its patch
- [ ] #2 Settings shows no built-in Claude bridge switch and no claude CLI sign-in badge
- [ ] #3 OpenSpec specs that describe the bundled bridge are updated or removed
- [ ] #4 A fresh profile can run an Anthropic plan thread and an OpenAI plan thread end to end
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Waits on TASK-470.20: the user decides which Claude plan sign-in stays before the bridge is removed (found by TASK-442.1, 2026-12-31).
<!-- SECTION:NOTES:END -->
