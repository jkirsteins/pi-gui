---
id: TASK-470.18
title: >-
  Usage limit notices name the provider that refused the request when a virtual
  model routes to another one
status: To Do
assignee: []
created_date: '2026-12-30T11:53:54Z'
labels:
  - providers
  - billing
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/319
parent_task_id: TASK-470
priority: low
type: bug
ordinal: 780000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a virtual model is listed under one provider but sends its requests to another. When such a request hits a usage limit, the app names the provider the model is listed under, not the one that refused it. The user reads "Anthropic plan limit reached" when it was OpenAI.

Where: packages/pi-sdk-driver/src/session-usage.ts:185 reads the provider from context.model, the selected model; lines 211-212 take the model's id and name the same way (line numbers on PR #319 head 5355c1e91). pi's after_provider_response event gives extensions only the status and headers, not the model that answered.

Shown with a fake local server on 5355c1e91 (reviewer of TASK-470.5): a virtual model registered under anthropic routed an extension-started turn to openai-codex, and /codex/responses returned a proven plan limit 429. The text of the stopped run named OpenAI correctly. Both the providerLimit event and runFailed.limitProvider named anthropic, expected openai-codex.

From reading the code, not run in Electron:
- The limit strip and the system notification use that event's provider, so they say Anthropic.
- If the app already tracks an active limit for the wrongly named provider, the new limit notice can be suppressed as a duplicate.

When: only when a virtual model routes to another provider. Ordinary models and routes within one provider are not affected. The reviewer found no virtual model registered in the app or its bundled extensions, but per the workflow lead pi itself supports router models such as router/auto (TASK-470.12), so this is a real case here. No user has reported it. Not run on jk; the line is the same there.

Decided on the out-of-scope card (workflow lead, 2026-12-30): file it under this epic, do not fix it in TASK-470.5 (PR #319).

Related tasks: TASK-470.12 (virtual router models), TASK-470.5 (stop on billing mismatch).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a virtual model routes to another provider and that provider refuses the request for a usage limit, the limit strip and the notification name the provider that refused it
- [ ] #2 An active limit of the provider the virtual model is listed under does not suppress that notice
<!-- AC:END -->
