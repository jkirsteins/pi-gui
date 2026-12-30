---
id: TASK-470.5
title: >-
  A response billed differently from the thread's chosen billing type stops the
  run with a plain message
status: Done
assignee: []
created_date: '2026-12-24T07:13:03Z'
updated_date: '2026-12-30T17:06:41Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.2
  - TASK-470.4
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 628000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's rule is "if we think we're using plan but we're using API, that is a bug; if we think we're using extra usage but it is off, that is a bug". The app must catch that itself instead of trusting its own labels.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a response's billing type differs from the thread's chosen one, the run stops and the thread shows a readable message naming the chosen and the reported billing type
- [ ] #2 When the plan limit is reached and extra usage is not available, the run stops and says so instead of switching billing type
- [ ] #3 Unit tests cover plan-vs-API, plan-vs-extra-usage and extra-usage-unavailable mismatches
- [ ] #4 The desktop model picker offers Extra usage for Anthropic and OpenAI when the plan sign-in works; such a thread uses the plan first and may continue on extra usage, and the choice survives a restart
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided in TASK-470.4 (2026-12-27): the model picker offers only Plan and API key. This task adds the Extra usage choice to the picker together with the stop rule, because extra usage uses the plan sign-in and the choice only means 'this thread may continue on extra usage after the plan limit'.

Change: stop-on-billing-mismatch. Confirmed scope (2026-12-30): stop rule plus an Extra usage choice in the desktop picker. Left out: a billing choice on the phone, Claude bridge threads, Extra usage as a default for new threads (TASK-470.7).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #319: https://github.com/jkirsteins/pi-gui/pull/319
<!-- SECTION:FINAL_SUMMARY:END -->
