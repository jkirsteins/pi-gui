---
id: TASK-511
title: >-
  Settings lets a user save an Anthropic or OpenAI API key even when the key's
  environment variable is set
status: To Do
assignee: []
created_date: '2026-12-27T08:18:15Z'
labels:
  - providers
  - settings
dependencies: []
priority: low
type: bug
ordinal: 717000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while building TASK-470.3 (PR #280, change plan-and-api-key-credentials).

What: when ANTHROPIC_API_KEY (or OPENAI_API_KEY) is set in the environment and no key is saved in pi-gui, the provider row in Settings shows the key as managed by the environment and has no "Set API key" button. The user cannot save a stored key from Settings without first unsetting the variable.

Where: apps/desktop/src/features/settings/settings-providers-section.tsx, settings-utils.tsx, and inferProviderAuthSource in packages/pi-sdk-driver/src/runtime-supervisor.ts.

Related tasks: TASK-470.3, TASK-470.7.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With ANTHROPIC_API_KEY or OPENAI_API_KEY set and no saved key, Settings offers Set API key for that provider and saving it stores the key in secure storage
<!-- AC:END -->
