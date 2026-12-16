---
id: TASK-423.4
title: >-
  Try Haiku 5.5 for the lifecycle gate check, shadow-tested against past gate
  verdicts
status: To Do
assignee: []
created_date: '2026-12-16T12:12:09Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: low
type: spike
ordinal: 521000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423. Moved here from TASK-421.

The lifecycle gate check (plugins/lifecycle/src/gate-agent.ts) is a one-shot checklist judge that answers yes/no per fixed checklist item and replies with JSON pass/fail, for the design, scope and amendment gates. Today it runs on claude-bridge/claude-opus-5-5 at medium (plugins/lifecycle/roles.json, "gate").

Anthropic's 2026 guidance recommends trying Haiku 5.5 first for high-volume work whose output can be checked, and the Opus 5.5 prompting guide suggests "a separate, smaller model" to check a conversation against a completion condition. Sources: https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence and https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5.

Risk: a weaker gate passes bad specs or fails good ones, and gate failures cost designer and implementer turns. So do not switch blind. Collect past gate inputs and Opus verdicts (gate calls are not saved in the thread logs today, so first find or add a way to record them), replay them on claude-haiku-5-5 at medium and on Sonnet 5.5 at low, and compare verdict agreement. Switch only if agreement is high, especially on failures.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A replay of at least 30 past gate inputs on the candidate model reports verdict agreement with the recorded Opus verdicts, split by pass and fail
- [ ] #2 A written decision to switch the gate model or keep Opus, with the agreement numbers, is recorded in the task notes
<!-- AC:END -->
