---
id: TASK-423.5
title: Implementer at low effort first, retry at high after a failed gate or CI run
status: Done
assignee: []
created_date: '2026-12-16T12:12:14Z'
updated_date: '2026-12-30T14:17:43Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: low
type: enhancement
ordinal: 522000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423. Moved here from TASK-422.

The implementer runs on claude-bridge/claude-sonnet-5-5 at medium and is about a quarter of Claude plan spend. Anthropic's 2026 cost guide reports that running at low effort and re-running failures at high gives "about 40% lower cost... at the same pass rate", given a reliable failure signal (https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence). The lifecycle has such signals: every scenario has a "Verified by" command run by the pr gate, and CI runs on every push. Today lead.md's effort rule picks medium by default and allows high only after a worker skipped work (with a Reason: line).

Idea: default the implementer brief to low; when the pr gate or CI fails on its work, raise effort to high for the retry. Open questions: raising effort on the same implementer thread (one implementer per task is enforced) or per-message effort; interaction with the Reason: rule and the 3-attempt cap (TASK-398); whether low effort raises the failure rate enough to erase the saving. Measure before and after with ~/.pi/agent/sessions/*.jsonl.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The implementer starts at low effort by default, and pi-gui raises it to high for the rest of the task after a failed scenario check in a gate
- [x] #2 The before numbers (implementer cost per merged task and gate failure rate at medium) are recorded in the task notes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Deferred by the user; the low-then-high implementer retry waits until after 423.1, 423.2 and 423.3. A lead started this subtask on 2026-12-16 from the epic workflow and stopped it in discuss; nothing was built and no pull request was opened.

Findings from that discuss:
- The plugin sets a worker's effort once, from the brief header (plugins/lifecycle/extensions/lifecycle.ts assignRole -> pi.setThinkingLevel; src/assign.ts nextAssignment). It never changes it later. Effort above the role default needs a "Reason:" line or the brief is refused.
- One implementer thread per task is enforced, so a retry at high must raise effort on the same implementer thread.
- The Claude bridge sends the thread's current effort on every turn (pi-claude-bridge src/index.ts, effortForReasoning(model, options.reasoning)), so a mid-thread change applies from the next turn. Claude Code docs say the prompt cache survives effort changes on Opus 5.5 and Sonnet 5.5.
- A pr gate failure is seen by the plugin (scenario checks run inside set_stage). A CI failure is not: the lead or the PR Babysitter reads it from GitHub and relays it to the implementer as a message.

Design options considered:
1. (Preferred when this resumes) The plugin raises the implementer to high itself after a failed scenario check in the pr gate (or the final monitor check), recorded in the task state; the implementer thread runs at high from its next turn. For a CI failure, the lead starts its message to the implementer with a line like "Effort: high", and the plugin applies it.
2. The lead raises effort with a message line in both cases. One mechanism, but nothing enforces it.
3. Only the plugin, only for gate failures; CI out of scope. Smallest, but meets only half of AC #1.
In all options, once raised, the implementer stays at high for the rest of the task, and the 3-attempt cap (TASK-398) stays as it is. roles.json implementer effort would go medium -> low, and lead.md's implementer effort rule would change to match.

Lifecycle task "Implementer low-then-high effort retry" was dropped: Deferred by the user; the low-then-high implementer retry waits until after 423.1, 423.2 and 423.3

OpenSpec change: implementer-low-effort-first

User decision 2026-12-30: raise after a failed scenario check only. The CI trigger was dropped: a search of the messages to 148 implementer threads since Dec 17 found 2 real CI failures passed on (a prettier error, and a semantic conflict from merging jk). Back when CI failures often reach the implementer. The "after" numbers moved to a follow-up task, because they need merged tasks on the new default.

Before numbers (from ~/.pi/agent/sessions/*.jsonl, tasks whose lead is titled [Merged], implementer started at medium, threads created since 2026-12-17, 125 tasks):
- Cost per task at approximate API list prices (USD per million tokens: input 3, output 15, cache read 0.3, cache write 6): quartile 1 $2.61, median $6.17, quartile 3 $12.88, mean $10.80
- Tokens per task, all kinds: median 11.2M, mean 21.8M. Assistant turns: median 99, mean 119
- Tasks with a failed scenario check at the pr gate: 22 of 125 (18%), 26 failures. Any pr gate failure: 42 of 125
- Low effort: only 9 tasks, all small (mean $0.73), so not comparable
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #326: https://github.com/jkirsteins/pi-gui/pull/326
<!-- SECTION:FINAL_SUMMARY:END -->
