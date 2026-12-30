---
id: TASK-470.6
title: >-
  A billing check in Settings proves each signed-in maker and billing type is
  charged as shown
status: Done
assignee: []
created_date: '2026-12-24T07:13:06Z'
updated_date: '2026-12-30T20:36:38Z'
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
- [ ] #1 The user can verify how each signed-in maker and billing type is billed with what the app already has: one thread per billing type and its Billed to row
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scope decision, 2026-12-30, by the user: build nothing, use a thread per billing type. The four criteria for a check button in Settings were dropped. Why: since TASK-470.2 each thread shows Billed to from what the provider reported, and since TASK-470.5 a reply billed differently from the thread's billing type stops the run with both types named. Known gaps that stay: a full check takes one thread per maker and billing type (up to 4), and a reply with unknown billing does not stop a run.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: The user chose to build nothing. The app already lets the user verify billing: each thread shows "Billed to" from the provider's report, and a reply billed differently from the thread's billing type stops the run.
<!-- SECTION:FINAL_SUMMARY:END -->
