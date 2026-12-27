---
id: TASK-470.8
title: >-
  Limit strip, plan readings and extra usage warnings work for threads on
  built-in plan sign-ins
status: Done
assignee: []
created_date: '2026-12-24T07:13:12Z'
updated_date: '2026-12-27T16:32:33Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.2
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 631000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the limit strip, plan-limit hover card and extra usage warning were built around the bridge. They must keep working, and name the maker and billing type, once threads run on built-in providers.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A built-in Anthropic plan thread updates the limit strip and plan readings exactly as a bridge thread did
- [ ] #2 Extra usage warnings name the maker and model, not a provider id
- [ ] #3 Existing limit tests pass with built-in provider responses in place of bridge responses
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: limit-texts-name-maker-and-billing. Decision: limit texts name maker + billing type, model by display name.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #284: https://github.com/jkirsteins/pi-gui/pull/284
<!-- SECTION:FINAL_SUMMARY:END -->
