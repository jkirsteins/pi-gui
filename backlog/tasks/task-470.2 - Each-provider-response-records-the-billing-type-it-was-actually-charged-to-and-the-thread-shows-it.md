---
id: TASK-470.2
title: >-
  Each provider response records the billing type it was actually charged to,
  and the thread shows it
status: Done
assignee: []
created_date: '2026-12-24T07:12:54Z'
updated_date: '2026-12-27T11:06:22Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.1
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 625000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the app cannot promise "plan" or "API" unless it knows what each response was charged to. This makes the real billing type visible per thread, from the provider's own signal found in the proof subtask.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every Anthropic and OpenAI response of a thread is classified as plan, extra usage or API from the provider's signal
- [x] #2 The thread shows the billing type of its latest response
- [x] #3 Unit tests cover each classification from recorded response signals, including a response with no signal (unknown, never guessed)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: record-response-billing-type
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #279 merged into jk. One shared classifier (packages/pi-sdk-driver/src/response-billing.ts, re-exported by scripts/plan-billing.mjs) classifies every Anthropic and OpenAI response as plan, extra usage, API key or unknown with the TASK-470.1 rules. Each thread keeps its latest billing type in memory (unknown after restart); the context meter card shows "Billed to" and Cost follows it in the card and task summary (text decided in pi-client-core). pi-gui sessions use SSE so ChatGPT Plus/Pro reports headers; real ChatGPT refusals now reach the limit strip (accepted). Spec: openspec/specs/response-billing.
<!-- SECTION:FINAL_SUMMARY:END -->
