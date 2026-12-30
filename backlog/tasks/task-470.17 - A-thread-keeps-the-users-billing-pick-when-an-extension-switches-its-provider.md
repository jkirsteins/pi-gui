---
id: TASK-470.17
title: A thread keeps the user's billing pick when an extension switches its provider
status: To Do
assignee: []
created_date: '2026-12-30T11:02:01Z'
labels:
  - providers
  - billing
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/319
parent_task_id: TASK-470
priority: medium
type: bug
ordinal: 778000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a thread stores one billing choice, together with its provider. When an extension switches the thread's model to another provider, the user's pick can be lost or shown wrongly. That breaks the epic's rule: billing follows the user's choice. The user's words from the epic: "if we think we're using plan but we're using API, that is a bug".

1. The pick is lost. The user picks API key on an Anthropic thread. An extension switches the thread to OpenAI and the user sends a message there. The app stores the default billing type for OpenAI. Back on Anthropic, the API key pick is gone. The designer of TASK-470.5 ran this for API key; it works the same way on jk. By the same code, an Extra usage pick is lost too.
2. The picker can show the wrong type. An extension moves an OpenAI API key thread to Anthropic and starts a turn itself. That turn bills to the Anthropic API key and does not stop. The thread's config then names no billing type, so the picker can show Plan until the user sends or picks. The billing was run; the picker part comes from reading the code.

No user has reported either one.

Why it matters more later (from the workflow lead): the lifecycle plugin is such an extension in this app. It sets role models, switches worker models, and falls back from the reviewer's OpenAI model to Anthropic. So this is likely to happen once TASK-470.9 moves the roles onto maker + model + billing type.

Where: the billing choice code in packages/pi-sdk-driver/src/session-supervisor.ts (ensureSendBilling, sessionModelRuntime). See also Risks in the design of the OpenSpec change stop-on-billing-mismatch.

Found during review fix round 1 of TASK-470.5 (PR #319). Decided on the out-of-scope card (workflow lead, 2026-12-30): file it under this epic, do not fix it in TASK-470.5.

Related tasks: TASK-470.9 (lifecycle roles on maker + model + billing type), TASK-470.5 (stop on billing mismatch), TASK-470.16 (small-model requests follow the billing pick).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After an extension switches a thread to another provider and back, the thread still has the billing type the user picked, also when the user sent a message in between
- [ ] #2 After an extension switches the provider and starts a turn, the model picker shows the billing type that turn is billed to
<!-- AC:END -->
