---
id: TASK-470.9
title: Lifecycle roles run on maker + model + billing type instead of claude-bridge
status: To Do
assignee: []
created_date: '2026-12-24T07:13:15Z'
updated_date: '2026-12-31T10:54:06Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.4
  - TASK-470.5
  - TASK-470.20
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Waits on TASK-470.20: the user decides which Claude plan sign-in stays before the bridge is removed (found by TASK-442.1, 2026-12-31).
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-30T11:02:38Z

---

2026-12-30, from the workflow thread: TASK-470.17 (a thread loses its billing pick when an extension switches its provider) is not fixed yet. The lifecycle plugin switches models: it sets role models, switches worker models, and falls back from the reviewer's OpenAI model to Anthropic. After such a provider switch, the thread gets that provider's default billing type. That is harmless only while every role uses the default billing type (plan). If this task makes any role use a non-default billing type (API key or Extra usage), or the reviewer fallback lands on the wrong type, raise it with the workflow thread before design: TASK-470.17 then has to land first.

---
<!-- COMMENTS:END -->
