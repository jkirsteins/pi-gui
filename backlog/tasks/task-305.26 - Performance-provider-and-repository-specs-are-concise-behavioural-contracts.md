---
id: TASK-305.26
title: Performance, provider and repository specs are concise behavioural contracts
status: To Do
assignee: []
created_date: '2027-01-01T06:40:41Z'
labels:
  - lifecycle
dependencies:
  - TASK-305.20
parent_task_id: TASK-305
priority: medium
type: chore
ordinal: 830000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
Many specs in openspec/specs read like automated tests, not behavioural contracts. They carry fixture values, input permutations, internal call assertions and long AND chains. The real product rules are hard to find, and the text breaks when a detail changes.

The user's words (2026-12-31): "I want existing specs cleaned up too. Remove overly granular specs and simplify the rest to be atomic."

This is one of 7 areas. The user chose this split on a card on 2027-01-01. TASK-305.20 does the first area; its merged pull request shows the method and the level of detail to copy.

## Rules to apply (the user's words, 2026-12-16)
Write OpenSpec specifications as durable, concise behavioural contracts, not as descriptions of automated tests.
- Each requirement should describe one observable behaviour.
- Each scenario should cover one coherent behavioural case.
- Use AND only to extend the preceding condition, action or outcome, not to append unrelated test cases.
- Avoid arbitrary test fixture values, exhaustive input permutations, internal call assertions and test execution commands.
- Include exact numerical limits only when they represent meaningful product or protocol constraints.
- Define shared constraints centrally rather than repeating them across scenarios.
- Preserve important edge cases without reproducing the mechanics of their automated tests.
- Prefer the smallest specification that unambiguously captures the intended behaviour.
- When fixing a bug, amend the underlying behavioural contract rather than mechanically appending a regression test description.

## Scope
These 42 capability specs under openspec/specs: app-quit, bundled-claude-bridge, bundled-cli-tools, bundled-mcp-servers, bundled-skills, code-guardrails, desktop-test-model, disk-space-pause, electron-install, fork-ci, lag-probe, lag-workload, load-pause, main-state-copies, mcp-sign-in, packaged-app-dependencies, plan-billing-proof, plan-limit-estimate, plan-limit-readings, process-containment, provider-api-keys, provider-limit-status, render-scope, renderer-crash-recovery, renderer-ipc, renderer-memory, repo-checks, response-billing, runtime-processes, shared-mcp-servers, slow-main-test-hook, startup-loading, startup-problems, state-pushes, streaming-cost, task-disk-space, test-dock-icon, thread-billing, tracked-ignored-files, ui-state-persistence, usage-warning, window-state-payload.

## Decisions by the user
- Remove spec text, not automated tests. App code and tests do not change.
- Keep the meaning of each product rule. Ask before one is dropped.
- When a spec and the app disagree, report it to the user and do not change it silently.
- It is a text cleanup with no behaviour change, so the change edits the main specs directly and is marked as having no specs (`skip_specs: true`).
- Requirement names that open OpenSpec changes use stay the same, so those changes can still be archived. Check the open changes and pull requests again when this task starts.

Related tasks: TASK-305.20 (first area, method), TASK-305.18 (the writing rules and the design check), TASK-305.19 (what belongs in a spec at all), TASK-387 (specs that fail strict validation).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the specs of this area, each requirement states one observable behaviour and each scenario covers one case, following the nine writing rules
- [ ] #2 An independent comparison of the old and new text finds no product rule or important edge case lost without the user's agreement
- [ ] #3 No spec of this area has a `Verified by` line
- [ ] #4 Every spec of this area passes strict OpenSpec validation
<!-- AC:END -->
