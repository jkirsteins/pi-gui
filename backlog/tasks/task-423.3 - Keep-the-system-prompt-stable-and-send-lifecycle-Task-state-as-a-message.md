---
id: TASK-423.3
title: Keep the system prompt stable and send lifecycle Task state as a message
status: Done
assignee: []
created_date: '2026-12-16T12:11:30Z'
updated_date: '2026-12-16T13:22:33Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: high
type: enhancement
ordinal: 520000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423 (read it for the measurements and sources).

Today plugins/lifecycle/extensions/lifecycle.ts (before_agent_start) appends role prompts and a "# Task state" block (stage, task name, kind, change or plan file, worktree, primary checkout, worker list, base branch) to the system prompt on every run. When the stage or the worker list changes, the system prompt changes. The prompt cache is a byte-exact prefix match (tools, then system, then messages), so everything after the change, the whole conversation, is written to the cache again. Anthropic's cost guide shows the same effect from "a 25-token status line" and recommends moving status to the end of the newest user turn; editing the system prompt cost about 25 to 50x as much as sending the same text as a message. Also, Claude Code builds its system prompt once per conversation (until compaction), so through the claude-bridge a changed Task state may never reach the model at all, which would be a correctness bug. Check this first, in a spike.

Measured: lead threads rewrote about 80k tokens about 1,060 times in 10 days; about 45% of those within 5 minutes of the previous turn, keeping a 15 to 40k cached prefix. About 22% of all Claude spend is cache writes.

Wanted: a thread's system prompt stays byte-for-byte the same for the life of the thread (or changes only at points that already break the cache, such as compaction). When Task state differs from what the thread last saw, the thread gets the new Task state as a message at the end of the conversation. Also look for other per-run content in the system prompt (for example the backlog or setup sections) that can change mid-thread.

While here, check which cache TTL the bridge gets for lead threads (Claude Code requests 1h on a subscription for the main conversation, 5m for subagents); about 55% of lead rewrites follow gaps over 5 minutes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a stage change or a new worker, the next run's system prompt is byte-for-byte identical to the previous run's
- [ ] #2 The thread receives the new Task state as a message before its next turn
- [ ] #3 In a real claude-bridge thread, the turn after a stage change reads most of the conversation from cache instead of writing it again
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: stable-system-prompt-task-state.

Findings from discuss (2026-12-16):
- Confirmed cost: across 244 lead threads, the first turn after a successful set_stage wrote a median 58k tokens to cache and read 17k; other run starts wrote 1.2k and read 82k.
- Not a correctness bug: the claude-bridge hashes the system prompt per fresh query (promptDigest in syncSharedSession); a change takes the "prompt-changed" path and re-imports the whole history into a new Claude Code session, so the model does see the new Task state. The cost is the full cache rewrite.
- pi's own prompt-section patches (systemPromptOptions sections sent as mid-conversation system messages) do not help on the bridge: toBridgeContext folds them back into one system prompt. Task state must go as an ordinary conversation message.
- Other per-run content in the system prompt changes at most once per thread (role assignment on first run, lifecycle setup notices, backlog created mid-thread, epic workflow section once the workflow starts).
- Cache TTL: bridge writes used 1h until about 22:00 UTC Dec 15, 5m since; likely the account went onto overage. Report only here; the decision is filed as TASK-423.6.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #168: https://github.com/jkirsteins/pi-gui/pull/168
<!-- SECTION:FINAL_SUMMARY:END -->
