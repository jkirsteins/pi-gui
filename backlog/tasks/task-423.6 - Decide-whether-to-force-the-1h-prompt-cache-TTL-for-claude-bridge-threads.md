---
id: TASK-423.6
title: Decide whether to force the 1h prompt cache TTL for claude-bridge threads
status: Done
assignee: []
created_date: '2026-12-16T12:26:58Z'
updated_date: '2026-12-30T06:12:57Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: medium
type: spike
ordinal: 524000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423 (cut lifecycle token cost). Found while working on TASK-423.3 (keep the system prompt stable, send Task state as a message), which only reports this finding.

Decide whether pi-gui should force the 1-hour prompt cache TTL for claude-bridge threads, and do it if the numbers say it saves money.

Measured on 2026-12-16 from Claude Code transcripts the bridge writes (~/.claude/projects/*pi-gui*/*.jsonl, usage.cache_creation.ephemeral_1h_input_tokens / ephemeral_5m_input_tokens):
- Every bridge cache write up to about 22:00 UTC on 2026-12-15 used the 1h TTL (about 99k writes, Claude Code 2.1.321 bundled with the agent SDK).
- Since then about 5.4k writes used the 5m TTL. The Claude Code version did not change.
- Likely cause: the bundled Claude Code (function bMe in the binary) gives a subscriber the 1h TTL for the main conversation (query source "sdk" is on its 1h allowlist) but falls back to 5m while the account is using overage (isUsingOverage, extra usage past the plan limit).
- Overrides, checked first in this order: FORCE_PROMPT_CACHING_5M forces 5m; env CLAUDE_CODE_PROMPT_CACHE_TTL (main conversation) or CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL; the Claude Code setting promptCacheTtl / subagentPromptCacheTtl; ENABLE_PROMPT_CACHING_1H. The bridge already passes Claude Code a settings object and a child env (pi-claude-bridge src/index.ts, ccChildEnv and settings).
- Prices: a 1h cache write costs 2x the base input price, a 5m write 1.25x; a cache read 0.1x.
- About 55% of lead-thread cache rewrites (TASK-423 measurements, Dec 6-16) come after gaps longer than 5 minutes, so under 5m those gaps lose the cache.

Open question: whether 1h saves money depends on how the gaps between turns are spread (5-60 min gaps gain, very short or very long gaps lose). Measure that from ~/.pi/agent/sessions/*.jsonl turn timestamps per role before deciding. Also decide whether it applies to all roles or only leads.

Related tasks: TASK-423, TASK-423.3
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The gap distribution between turns per role is measured and the expected cost of 1h vs 5m TTL is compared
- [x] #2 Either the bridge threads get the TTL that measured cheaper, or the task records why nothing changes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decision (user, 2026-12-30, passed on by the workflow thread): change nothing, record the numbers. No code, no pull request.

Why nothing changes: 1h is the cheaper TTL overall, and pi-gui's claude-bridge threads already get it almost all the time. In Claude Code transcripts from Dec 5 to 29, bridge writes used 5m in one window only, about 22:00 UTC Dec 15 to 23:00 UTC Dec 16. Later 5m writes (Dec 27-29) came only from Claude Code CLI subagents, not from pi-gui.

Gap distribution between turn starts, Dec 17-26 (all 1h, after TASK-423.3), from ~/.pi/agent/sessions. Columns: turns | gap <=5 min | 5-60 min | >60 min | cache cost of 1h compared with 5m:
- all: 28,620 | 25,659 | 2,130 | 423 | 16 to 26% cheaper
- implementer: 10,142 | 9,377 | 600 | 61 | 26 to 32% cheaper
- designer: 8,889 | 8,557 | 144 | 85 | 1% cheaper to 2% dearer
- lead: 6,609 | 5,546 | 681 | 264 | 17 to 30% cheaper
- babysitter: 2,944 | 2,149 | 704 | 11 | 36 to 65% cheaper
- reviewer: 8 turns, too few to judge
The rest are first turns of a thread.

Method: price weights 0.1x read, 1.25x 5m write, 2x 1h write. For 5m, a gap of 5-60 min was modelled as a full rewrite except a shared prefix of 0 to 40k tokens; that assumption gives the ranges. Input and output tokens are not included.

Replay of the real 5m window: 1h would have saved an estimated $42 of about $635 at assumed API list prices (Opus $5, Sonnet $3 per million input tokens), about 7%.

Not verified: that overage caused the 5m window (inferred, account state not seen), and that an override works during overage (not tested; the precedence comes from this task's description).

If this is reopened: the no-code option is "promptCacheTtl": "1h" in ~/.claude/settings.json, which the bridge loads as user settings. It would also affect terminal use of Claude Code. Reopen if 5m windows become frequent.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: The user decided to change nothing. The 1-hour cache is cheaper overall, and pi-gui's Claude threads already get it almost all the time: one 5-minute window of about 25 hours between Dec 5 and Dec 29.
<!-- SECTION:FINAL_SUMMARY:END -->
