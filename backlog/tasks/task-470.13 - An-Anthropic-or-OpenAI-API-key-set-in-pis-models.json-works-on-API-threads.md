---
id: TASK-470.13
title: An Anthropic or OpenAI API key set in pi's models.json works on API threads
status: To Do
assignee: []
created_date: '2026-12-27T14:32:16Z'
labels:
  - providers
  - billing
dependencies: []
parent_task_id: TASK-470
priority: low
type: bug
ordinal: 727000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found after PR #280 (TASK-470.3, change plan-and-api-key-credentials) merged jk in. The billing credential view (packages/pi-sdk-driver/src/billing-credentials.ts) counts only three API key sources for anthropic and openai in api mode: the key saved in Settings (secure storage), an api_key entry in auth.json, and ANTHROPIC_API_KEY / OPENAI_API_KEY. A provider `apiKey` set in models.json is not counted, so a user whose only key is there gets "This thread bills to an API key, but no Anthropic API key is set" on API threads. Before PR #280 that key worked. Plan threads are not affected; the workaround is to save the key in Settings.

Decide: count a models.json key as an API key source, or move it into secure storage at start like auth.json keys. Keep the no-fallback rule between billing types.

Related tasks: TASK-470.3.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An anthropic or openai API thread whose only key is a models.json apiKey sends with that key (or the key is moved to secure storage and then used), proven by a test
<!-- AC:END -->
