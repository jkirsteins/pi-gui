---
id: TASK-470.3
title: >-
  Plan and API sign-ins for the same maker can be held at once, and a thread can
  use either
status: Done
assignee: []
created_date: '2026-12-24T07:12:57Z'
updated_date: '2026-12-27T15:28:07Z'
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
- [ ] #4 The user can add, replace and remove an Anthropic and an OpenAI API key in Settings
- [ ] #5 API keys are stored in the operating system's secure storage (for example the macOS Keychain), never in plain text on disk, in logs or in the renderer, proven by a test that checks the saved files and logs hold no key
- [ ] #6 Settings shows only that a key is set (for example its last 4 characters), never the full key
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: plan-and-api-key-credentials
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-24T08:25:14Z

---

2026-12-24, from the user: assume API-key billing works, because pi-gui's underlying API-key behavior is known to work, and build on top of it. API keys need secure storage and must be managed in Settings. TASK-470.1 proves only plan billing; its API-key part skips when no key is set.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #280 merged into jk (merge commit b419f2c1a). Plan sign-ins stay in pi's auth.json; Anthropic and OpenAI API keys move to an Electron safeStorage store in main and reach runtimes in memory only. A billing-aware credential view decides per thread: plan uses only the OAuth sign-in, api uses only the saved / auth.json / env API key, with no fallback (a no-credential marker stops pi's env lookup). The billing type is stored per thread at its first send (plan when a plan sign-in exists, else api). Settings adds, replaces and removes both keys and shows only the last 4 characters. Literal keys in auth.json move to secure storage at start. Specs: openspec/specs/provider-api-keys, openspec/specs/thread-billing. Follow-ups: TASK-511, TASK-512, TASK-470.12, TASK-470.13, TASK-35 note.
<!-- SECTION:FINAL_SUMMARY:END -->
