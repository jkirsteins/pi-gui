---
id: TASK-423.6
title: Decide whether to force the 1h prompt cache TTL for claude-bridge threads
status: To Do
assignee: []
created_date: '2026-12-16T12:26:58Z'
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
- [ ] #1 The gap distribution between turns per role is measured and the expected cost of 1h vs 5m TTL is compared
- [ ] #2 Either the bridge threads get the TTL that measured cheaper, or the task records why nothing changes
<!-- AC:END -->
