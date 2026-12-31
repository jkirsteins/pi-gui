---
id: TASK-423.4
title: >-
  Try Haiku 5.5 for the lifecycle gate check, shadow-tested against past gate
  verdicts
status: Done
assignee: []
created_date: '2026-12-16T12:12:09Z'
updated_date: '2026-12-30T17:18:29Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Deferred by the user; the gate trial waits until after TASK-423.1, TASK-423.2 and TASK-423.3. (Lead thread task-423-4-try-hai-10a52b, 2026-12-16, stopped in discuss, nothing built.)

Findings from discuss:
- Gate inputs are not saved anywhere. Lead thread logs keep only the verdict line (for example "Independent design check: FAILED."). The design snapshot the gate reads is deleted right after the check (plugins/lifecycle/extensions/lifecycle.ts, snapshotChange + rmSync). Claude Code (~/.claude/projects) does not keep real gate calls either.
- Rebuilding inputs from git is unreliable: designs are often committed after the check ran, so inputs of failed checks are mostly lost.
- Gate volume is high: lead logs from Dec 6 to 16 show several hundred gate verdicts (roughly tens per day), about 1 in 4 failed.
- About 50 synthetic gate prompts with Opus replies (mostly amendment checks) remain in ~/.claude/projects/*rca-eval* from an earlier eval.
- claude-haiku-5-5 is available through claude-bridge.

Preferred approach when this resumes: first record every gate call locally (prompt, model, effort, raw reply, verdict), then replay at least 30 recorded calls on Haiku 5.5 medium and Sonnet 5.5 low and compare agreement split by pass and fail.

Lifecycle task "Haiku gate trial" was dropped: Deferred by the user; the gate trial waits until after 423.1, 423.2 and 423.3

2026-12-30, lead thread "Haiku gate trial": the user chose to replay rebuilt past gate inputs now instead of adding a recording log. The earlier finding that inputs cannot be rebuilt was too pessimistic: replaying the write/edit tool calls in ~/.pi/agent/sessions up to each gate call rebuilds 140 of 823 design checks (38 FAILED, 102 passed) with every rebuilt file confirmed against a git blob. Rough cost estimate at API list prices: gate about $5 of about $550 a day (about 1%).

Replay results, 2026-12-30. Reference = recorded verdict and a fresh Opus 5.6 medium run agree. Bar set before the runs: at least 90% of reference FAILED failed, at least 90% of reference passed passed, at most 1 unreadable reply.

Spike 1, 106 past checks (66 design, 40 scope), reference 27 FAILED / 54 passed:
- Haiku 5.5 medium: 26/27 and 31/54 (57%). Misses the bar.
- Sonnet 5.6 low: 25/27 (93%) and 49/54 (91%). Meets it narrowly; one more wrong verdict on either side misses it.
- Agreement with all recorded verdicts, FAILED / passed: Opus medium 27/46 and 54/60, Sonnet low 38/46 and 53/60, Haiku medium 42/46 and 31/60.

Spike 2, 98 held-out checks, reference 22 FAILED / 51 passed, one call per check:
- Haiku high, today's prompt, two runs: 20/22 and 29/51, then 19/22 and 33/51.
- Haiku medium, tighter prompt, two runs: 20/22 and 40/51, then 20/22 and 47/51. Not reliable: 10 of 98 verdicts flipped.
- Sonnet low, tighter prompt: 19/22 and 47/51. Misses the bar, so the prompt stays as it is.

Mean cost per check at list prices: Opus medium $0.080, Sonnet low $0.042, Haiku medium $0.003. At about 50 checks a day Sonnet saves about $2 a day.

Bug found: the gate's effort never reaches the model. The plugin passes reasoningEffort, the claude bridge reads options.reasoning.

Not covered: amendment checks, and the checklist wording that reads scenario checks from tasks.md.

Decision rule from the user: no extra steps in the gate; if Haiku does not perform decently, cap at Sonnet for now. OpenSpec change: gate-on-sonnet-low.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #329: https://github.com/jkirsteins/pi-gui/pull/329
<!-- SECTION:FINAL_SUMMARY:END -->
