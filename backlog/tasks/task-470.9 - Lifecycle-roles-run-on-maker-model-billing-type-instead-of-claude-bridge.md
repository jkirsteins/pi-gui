---
id: TASK-470.9
title: Lifecycle roles run on maker + model + billing type instead of claude-bridge
status: To Do
assignee: []
created_date: '2026-12-24T07:13:15Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.4
  - TASK-470.5
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 632000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle role table (plugins/lifecycle/roles.json) and the reviewer fallback name claude-bridge models. They must name the in-house choice (for example Anthropic Opus 5.5 on the plan) so the bridge can go.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every role and the reviewer fallback use a maker + model + billing type choice with no claude-bridge model
- [ ] #2 A role whose billing type has no sign-in reports it plainly instead of failing a run
- [ ] #3 Role and fallback tests pass with the new choices
<!-- AC:END -->
