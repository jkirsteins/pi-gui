---
id: TASK-470.3
title: >-
  Plan and API sign-ins for the same maker can be held at once, and a thread can
  use either
status: To Do
assignee: []
created_date: '2026-12-24T07:12:57Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.1
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 626000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user wants to switch between plan and API billing for the same maker. Today pi keeps one credential per provider id, so signing in to the Claude plan and adding an Anthropic API key cannot both be active choices.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A user can be signed in to the Claude Pro/Max plan and hold an Anthropic API key at the same time, and likewise for OpenAI
- [ ] #2 A thread set to plan sends with the plan sign-in and a thread set to API sends with the API key, proven by a test that inspects the credential used
- [ ] #3 Removing one credential leaves the other working
<!-- AC:END -->
