---
id: TASK-15
title: OpenSpec set up, and the setup's own behaviour as specs
status: Done
assignee: []
created_date: '2026-12-05T18:01:19Z'
updated_date: '2026-12-05T19:20:05Z'
labels:
  - openspec
  - lifecycle
  - docs
milestone: m-0
dependencies:
  - TASK-1
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: task
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the contract for every task is an OpenSpec change. Its scenarios are the acceptance criteria, each with a "Verified by" command, and the gates read it. So OpenSpec must be installed and initialised before the lifecycle can run in this repo.

Second purpose, asked for by the user mid-build: treat the pi-gui setup (the fork plus the lifecycle plugin) as one product and write its own behaviour as OpenSpec specs in this repo, starting with the model and effort defaults. The specs then are the living description of how the setup behaves, and each scenario's check runs here. This is also why the plugin moved from `claude-toolkit` into the fork at `plugins/lifecycle/` (ledger ruling): a spec's checks must run in the repo the spec lives in.

Decided:
- The OpenSpec CLI is installed globally (`@fission-ai/openspec`), and its own pi integration is used for the per-repo commands and skills.
- `openspec/` is initialised in the fork on `jk`.
- Scenario format: each scenario carries the line "Verified by" with an exact command that needs no human and exits non-zero on failure.
- First spec to write: the model and effort defaults. Implementer on Sonnet 5.5; lead, verifier, reviewer, PR Babysitter and the gate check on Opus 5.5; agents choose effort but never model; a model the user sets by hand is kept.
- Then the rest of the setup's behaviour, which the other MVP tasks define: stages and `set_stage`, the edit guard, the three gates, always push, review rules, the PR Babysitter, the backlog pin, role names in the sidebar.

State (commit `673d326`): `openspec/` exists with the `spec-driven` schema, an empty `openspec/specs/`, an empty `openspec/changes/archive/`, and the OpenSpec pi skills under `.agents/skills/openspec-*`. No spec has been written yet.

Not yet recorded as checked: that `openspec validate --strict` accepts a scenario carrying the "Verified by" line.

Left to the builder: how the behaviour is split into capabilities and what they are called.

Related open question, tracked as a Later task: where OpenSpec files live for repositories the user does not own.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 openspec --version exits 0
- [ ] #2 openspec validate --all --strict exits 0 on branch jk
- [ ] #3 A spec under openspec/specs/ covers the model and effort defaults with requirements for: implementer on Sonnet 5.5, every other role on Opus 5.5, agents choose effort but never model, a model set by the user is kept
- [ ] #4 A script finds a Verified by line in every scenario under openspec/specs/ and exits non-zero if one is missing
- [ ] #5 Every Verified by command in the model and effort spec exits 0 when run from the repo root
- [ ] #6 Specs exist for the stages, the edit guard, the three gates, always push, the review rules, the PR Babysitter and the backlog pin, each passing the same two checks
- [ ] #7 A pi thread started in the fork lists the openspec skills
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. OpenSpec 2.3.0 initialised with pi skills. openspec/specs holds 8 capabilities; every scenario names its check, run through plugins/lifecycle/bin/check.mjs so a renamed or missing test fails. Changes archived: add-task-lifecycle, harden-gates, use-claude-bridge, warning-leads-status.
<!-- SECTION:FINAL_SUMMARY:END -->
