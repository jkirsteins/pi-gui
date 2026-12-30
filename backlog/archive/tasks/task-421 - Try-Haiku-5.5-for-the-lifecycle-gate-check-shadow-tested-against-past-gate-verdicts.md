---
id: TASK-421
title: >-
  Try Haiku 5.5 for the lifecycle gate check, shadow-tested against past gate
  verdicts
status: To Do
assignee: []
created_date: '2026-12-16T12:08:38Z'
updated_date: '2026-12-16T12:12:27Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
priority: low
type: spike
ordinal: 515000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: token-cost review on 2026-12-16 (lead thread "are-we-wasteful-wi-5f2560"). The lifecycle gate check (plugins/lifecycle/src/gate-agent.ts) is a one-shot checklist judge that answers yes/no per fixed checklist item and replies with JSON pass/fail. It runs for the design, scope and amendment gates. Today it runs on claude-bridge/claude-opus-5-5 at effort medium (plugins/lifecycle/roles.json, "gate" entry).

Published guidance (Anthropic, 2026) recommends trying Haiku 5.5 first for high-volume work whose output can be checked, and the Opus 5.5 prompting guide suggests "a separate, smaller model" to check a conversation against a completion condition. Sources: https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence and https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5.

Risk: a weaker gate passes bad specs or fails good ones, and gate failures cost designer and implementer turns, which cost more than the gate itself. So do not switch blind.

Plan: collect past gate inputs and Opus verdicts (gate calls are not saved in the thread logs today, so first find or add a way to record them), replay them on claude-haiku-5-5 at medium (and Sonnet 5.5 at low as a second candidate), and compare verdict agreement. Switch only if agreement is high, especially on failures.

Deferred from the change that lowers lead and designer effort to medium, moves the babysitter to Sonnet and moves Task state out of the system prompt.

Related tasks: TASK-181 (per-role model and effort override in Settings).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A replay of at least 30 past gate inputs on the candidate model reports verdict agreement with the recorded Opus verdicts, split by pass and fail
- [ ] #2 A written decision to switch the gate model or keep Opus, with the agreement numbers, is recorded in the task notes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-16T12:12:27Z

---

Moved into epic TASK-423 as TASK-423.4.

---
<!-- COMMENTS:END -->
