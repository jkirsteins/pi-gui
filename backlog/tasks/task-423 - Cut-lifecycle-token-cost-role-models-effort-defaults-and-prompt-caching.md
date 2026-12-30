---
id: TASK-423
title: 'Cut lifecycle token cost: role models, effort defaults and prompt caching'
status: Done
assignee: []
created_date: '2026-12-16T12:11:21Z'
updated_date: '2026-12-30T11:20:04Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
priority: medium
type: enhancement
ordinal: 517000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a token-cost review on 2026-12-16 (lead thread "are-we-wasteful-wi-5f2560") measured about 900 pi-gui threads from Dec 6 to 16 and compared them with Anthropic's and OpenAI's 2026 guidance.

Findings:
- Output tokens (including thinking) are only 12 to 17% of each role's cost. Re-reading the cached conversation every turn dominates, so turn count and context size matter most.
- Rough share of Claude plan spend (weighted by API list prices): designer (Opus, high) about 37%, lead (Opus, high) about 30%, implementer (Sonnet, medium) about 24%, babysitter (Opus) about 2%.
- Designers at high effort take about 2x the turns and use 4 to 5x the tokens of designers at medium, on every day in the data (partly because leads pick medium for easier designs).
- Anthropic's default effort for Opus 5.5 is medium; on SWE-bench Pro, medium solved 93.1% at $0.22 per task vs high 95.5% at $0.30. Higher effort also makes more tool calls.
- About 22% of spend is cache rewrites. Leads rewrote about 80k tokens about 1,060 times; about 45% of these happened within 5 minutes of the previous turn, keeping only a 15 to 40k cached prefix. The plugin appends a changing "Task state" block (stage, worker list) to the end of the system prompt on every run (plugins/lifecycle/extensions/lifecycle.ts, before_agent_start). Claude Code builds its system prompt once per conversation, so through the claude-bridge a changed block may also be ignored.
- Epic workflow threads (4 found) run about 150 turns and answered 101 subtask questions on the user's behalf.

Decisions the user made: lower designer and task lead default effort to medium, keep high for a lead while it runs an epic workflow, move the babysitter to Sonnet, keep the system prompt stable and send Task state as a message. Defer: gate on Haiku, implementer low-then-high retry.

Out of scope: the implementer and reviewer models, TASK-181 (per-role override in Settings).

Sources: our thread logs in ~/.pi/agent/sessions/*.jsonl (each assistant turn records model, thinkingLevel and usage; each thread records its lifecycle role in a `lifecycle-role` custom entry), Anthropic effort docs https://platform.claude.com/docs/en/build-with-claude/effort, Anthropic cost guide https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence, Claude Code prompt caching https://code.claude.com/docs/en/prompt-caching.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every subtask is Done or archived with a reason
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30: workflow finished. Merged: 423.1, 423.2, 423.3, 423.7, 423.8, 423.9. 423.6 Done with no code (user chose no change). 423.4 and 423.5 were closed in the workflow when deferred, and now run as separate task threads ("TASK-423.4 Haiku gate trial", "TASK-423.5 Implementer low then high"). The epic stays open until those two end.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: The token-cost analysis is answered, and every subtask the epic workflow ran has merged or completed. The two deferred subtasks now run as separate task threads, so this workflow thread has nothing left to do.
<!-- SECTION:FINAL_SUMMARY:END -->
