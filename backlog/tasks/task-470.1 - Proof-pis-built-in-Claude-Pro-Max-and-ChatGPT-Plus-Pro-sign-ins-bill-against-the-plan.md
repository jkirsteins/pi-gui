---
id: TASK-470.1
title: >-
  Proof: pi's built-in Claude Pro/Max and ChatGPT Plus/Pro sign-ins bill against
  the plan
status: Done
assignee: []
created_date: '2026-12-24T07:12:51Z'
updated_date: '2026-12-27T06:11:56Z'
labels:
  - providers
  - billing
dependencies: []
parent_task_id: TASK-470
priority: high
type: spike
ordinal: 624000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: retiring the Claude bridge is only safe if pi's built-in plan sign-ins are charged to the plan and not to extra usage or an API account. TASK-48 found an older pi's built-in Anthropic plan sign-in refused, which is why every role moved to the bridge. This decides go or no-go for the whole epic. The result also names the signal that tells each billing type apart for each maker, which later subtasks use.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A repeatable live check, run with the user's real sign-ins, sends one tiny request per maker through the built-in plan sign-in and exits non-zero unless the provider reports the plan was charged
- [ ] #2 The same check run with an API key reports API billing, not plan
- [ ] #3 The result names, for Anthropic and OpenAI, the provider signal that distinguishes plan, extra usage and API billing, and is written to the parent task's notes
- [ ] #4 If either maker's plan sign-in is refused or billed as extra usage or API, the parent task is flagged and the user is told before any other subtask starts
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: prove-plan-sign-in-billing. Spike 2026-12-24 on pi 1.8.0: both plan sign-ins (anthropic claude-haiku-4-5, openai-codex gpt-6-luna) returned HTTP 200 with plan signal headers. Go.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #276: https://github.com/jkirsteins/pi-gui/pull/276
<!-- SECTION:FINAL_SUMMARY:END -->
