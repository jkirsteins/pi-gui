---
id: TASK-512
title: Redact saved API keys from provider error text before it is stored or shown
status: To Do
assignee: []
created_date: '2026-12-27T08:28:08Z'
labels:
  - providers
  - security
dependencies: []
priority: low
type: enhancement
ordinal: 718000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #280 (TASK-470.3, change plan-and-api-key-credentials). A provider error message that repeats an API key is kept by pi in AssistantMessage.errorMessage, saved to the thread's session JSONL in plain text, and forwarded to the renderer through runFailed. Nothing removes known saved keys from that text first.

Today no realistic trigger is known: Anthropic answers "invalid x-api-key" and OpenAI masks the key. Only a user-configured endpoint (models.json) could echo it. It is a safety net for the secure-storage promise that keys never reach disk or the renderer.

Where: packages/pi-sdk-driver (session event forwarding, billing-credentials.ts holds the saved keys).

Related tasks: TASK-470.3.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A provider error whose text contains a saved Anthropic or OpenAI API key reaches neither the session JSONL nor the renderer with the key in it, proven by a test with a fake provider that echoes the key
<!-- AC:END -->
