---
id: TASK-470.16
title: >-
  Prompt refine and other small-model requests are billed the way the user
  picked
status: In Progress
assignee: []
created_date: '2026-12-30T10:12:54Z'
updated_date: '2026-12-30T20:44:30Z'
labels:
  - providers
  - billing
dependencies:
  - TASK-470.7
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
- [ ] #4 The activity summary of a running thread never uses the credential of another billing type than the thread's
- [ ] #5 The model filter in apps/desktop/tests/core/default-billing.spec.ts is removed, so the test checks the credential of every request
- [ ] #6 A project icon request uses the billing type of the default model
- [ ] #7 A thread stopped for its billing requests no activity summary until the user acts
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added 2026-12-30 from TASK-470.7 (PR #327), decided on the out-of-scope card by the workflow lead: the thread activity summary has the same fault, and here it is proven, not only read.

What happens: packages/pi-sdk-driver/src/thread-activity-summarizer.ts calls completeWithFallbackModel (small-model-session.ts), which gets no model and no billing type. With both a Claude plan and an Anthropic API key, the summary of an API key thread goes out on the plan.

Evidence: request logs of model-picker-billing.spec.ts, 3 runs on jk at e92a3bbf0 and 3 on the TASK-470.7 branch at a00617c00. Example from the first jk run: the thread's request has model claude-haiku-4-5 and x-api-key TESTKEY1111; 0.4 s later the summary request has model claude-haiku-5-5 and "Authorization: Bearer sk-ant-oat01-TESTPLAN". The threads' own requests had the right credential in every run. No summary went out on the API key.

Prompt refine uses the same function (read, not run). The tests in default-billing.spec.ts (TASK-470.7) skip these requests by model, so they do not guard this; that filter can go when this task is done.

Added 2026-12-30 from the review of TASK-470.7 (PR #327), decided on the out-of-scope card by the workflow lead: default-billing.spec.ts:43 looks only at requests for the thread's own model, because the activity summary can bill wrongly today. An extra wrong request on another model would be missed if a correct one also arrived (not reproduced). Remove the filter once the small requests follow the billing pick.

OpenSpec change: small-requests-follow-billing

Confirmed understanding (2026-12-30, by the user): each small request uses a small model of the same maker on the picked billing type, and is skipped when that type has no credential. The project icon follows the default model's billing. A claude-bridge thread counts as Anthropic Plan. Threads on other providers have no billing pick and keep today's behaviour. Building starts after TASK-470.7 (PR #327) is merged, because the saved default billing type and default-billing.spec.ts exist only there. Not included: stopping a small request that the provider moves from plan to extra usage; the summary for a thread with no output (TASK-470.19).
<!-- SECTION:NOTES:END -->
