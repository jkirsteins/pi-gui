---
id: TASK-470.7
title: >-
  First-run onboarding asks which model makers you want, signs you in, and sets
  default billing types
status: In Progress
assignee: []
created_date: '2026-12-24T07:13:09Z'
updated_date: '2026-12-30T06:12:41Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.4
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 630000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a fresh install today opens with no provider and a generic 'No models available' notice. The user wants onboarding that asks "Anthropic? OpenAI?", signs in to the chosen ones (plan sign-in and/or API key), and sets the default billing type, model and effort per maker. Threads can override these defaults.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On first launch with no Anthropic or OpenAI sign-in or API key and no saved default model, onboarding asks which makers to use and can be skipped; it does not come back after a skip or a finish
- [ ] #2 For each chosen maker the user can sign in to the plan, add an API key, or both
- [ ] #3 The user picks one default model with its billing type and one default effort, and new threads use them
- [ ] #4 Settings lets the user change the same defaults later
- [ ] #5 An Electron test shows onboarding on a fresh profile and not on a configured one
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: first-run-model-setup

Confirmed understanding (2026-12-30): one default model, billing type and effort, not one set per maker, because a new thread starts on one model. Extra usage is not offered as a default because the model picker offers only Plan and API key. Setup shows after the first folder is open, because sign-in needs a workspace.
<!-- SECTION:NOTES:END -->
