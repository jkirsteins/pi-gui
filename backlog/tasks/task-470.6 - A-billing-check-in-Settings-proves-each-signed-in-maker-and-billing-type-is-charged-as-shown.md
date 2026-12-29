---
id: TASK-470.6
title: >-
  A billing check in Settings proves each signed-in maker and billing type is
  charged as shown
status: To Do
assignee: []
created_date: '2026-12-24T07:13:06Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.5
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 629000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user wants billing to be verifiable at any time, not just trusted. One action sends a tiny request per signed-in maker and billing type and compares the reported billing type with the expected one.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Settings has a check action that sends one tiny request per signed-in maker and billing type and shows expected vs reported billing for each
- [ ] #2 A mismatch is shown as an error with the two billing types named
- [ ] #3 The check sends nothing for makers the user is not signed in to
- [ ] #4 Verified on the real Electron app
<!-- AC:END -->
