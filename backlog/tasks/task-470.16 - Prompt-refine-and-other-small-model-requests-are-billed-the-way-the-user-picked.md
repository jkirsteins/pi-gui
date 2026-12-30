---
id: TASK-470.16
title: >-
  Prompt refine and other small-model requests are billed the way the user
  picked
status: To Do
assignee: []
created_date: '2026-12-30T10:12:54Z'
labels:
  - providers
  - billing
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/319
parent_task_id: TASK-470
priority: medium
type: bug
ordinal: 775000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: some small requests run outside a thread, so they do not follow the billing type the user picked. Refining a prompt on the New thread screen can be billed to an API key although the user picked Plan or Extra usage there. That breaks the epic's rule: billing follows the user's choice, with no automatic fallback between billing types. The user's words from the epic: "if we think we're using plan but we're using API, that is a bug".

Found in the review of TASK-470.5 (PR #319) by reading the code. Nobody has reproduced it. The refine code is older than that task. The cost is one small request each time.

Where, as read on 2026-12-30 in packages/pi-sdk-driver/src/small-model-session.ts:
- Prompt refine: completeWithFallbackModel gets no model and no billing type. It takes the first model of FALLBACK_MODELS (anthropic, openai, google, github-copilot) that has a working credential.
- Thread title: runSmallModelPrompt keeps the billing type when the thread's model is passed with one, and then does not fall back. When none is passed, it uses the same fallback list.
- Project icon pick: calls runSmallModelPrompt with no model, so it always uses the fallback list. The user makes no billing pick for it, so decide in discuss which choice it follows.

Decided on the out-of-scope card (workflow lead, 2026-12-30): file it under this epic, and cover every small-model request that runs outside a thread's billing choice, so each follows the billing type the user picked.

Related tasks: TASK-470.5 (stop rule for a thread's own requests; it does not cover these requests), TASK-470.7 (default billing types).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Refining a prompt on the New thread screen uses only the credential of the billing type picked there
- [ ] #2 A small-model request made for a thread (its title) never uses the credential of another billing type than the thread's
- [ ] #3 When the picked billing type has no working credential, the small request is skipped or fails; it does not move to another billing type
<!-- AC:END -->
