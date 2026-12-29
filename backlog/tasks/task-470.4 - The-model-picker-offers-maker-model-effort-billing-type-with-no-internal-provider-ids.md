---
id: TASK-470.4
title: >-
  The model picker offers maker + model + effort + billing type, with no
  internal provider ids
status: Done
assignee: []
created_date: '2026-12-24T07:13:00Z'
updated_date: '2026-12-29T03:35:14Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.3
parent_task_id: TASK-470
priority: high
type: feature
ordinal: 627000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: users choose "Anthropic, Opus 5.5, plan, medium", not "claude-bridge/claude-opus-5-5". The picker and the thread header show that shape and only offer billing types the user is signed in for.

Epic context: the user wants to think in terms of "I want Anthropic models" or "I want OpenAI models", never "I want claude-bridge". A model choice is exactly four things: maker (Anthropic or OpenAI), model name, effort, and billing type (plan, extra usage, or API key). pi-gui runs everything on pi's built-in providers: Anthropic has an API key and a "Claude Pro/Max" plan sign-in; OpenAI has an API key (provider openai) and a "ChatGPT Plus/Pro" plan sign-in (provider openai-codex). The user picks default billing types during onboarding and sign-in, and each thread can override them. There is no automatic fallback between billing types. Billing truth comes from what the provider reports (for Anthropic the anthropic-ratelimit-unified-* response headers, which pi-gui already reads in packages/pi-sdk-driver/src/session-usage.ts). A billing type shown in the app that differs from the one actually charged is a bug.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The model picker and thread header show maker, model, effort and billing type, for example 'Anthropic - Opus 5.5 - Plan - medium'
- [ ] #2 Internal provider ids such as claude-bridge, anthropic and openai-codex are not shown for Anthropic and OpenAI models
- [ ] #3 Only billing types with a working sign-in are offered
- [ ] #4 A per-thread choice overrides the default and survives an app restart
- [ ] #5 Verified on the real Electron app
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: model-picker-billing-type
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #297: https://github.com/jkirsteins/pi-gui/pull/297
<!-- SECTION:FINAL_SUMMARY:END -->
