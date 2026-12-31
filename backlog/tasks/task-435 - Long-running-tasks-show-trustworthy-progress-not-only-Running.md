---
id: TASK-435
title: Long-running tasks show trustworthy progress, not only "Running"
status: Done
assignee: []
created_date: '2026-12-17T09:57:47Z'
updated_date: '2026-12-30T11:10:33Z'
labels:
  - lifecycle
  - progress
dependencies: []
priority: high
type: feature
ordinal: 555000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A lifecycle task can run in Build for hours while its row only says "Running" (seen on TASK-360.31, 2h+). The user cannot tell what it is doing, whether it is progressing, or whether it is going in circles. Research against public sources (Anthropic 'Effective harnesses for long-running agents' and 'Building effective agents', Claude Code agent view, Codex goal mode, GitHub Copilot agent, Devin, Amp, LangGraph, OpenHands StuckDetector) found: progress should come from environment facts (checks passing, commits), not agent self-report; Claude Code ships a hybrid row summary (model-free text every ~15 s plus a small-model summary at turn end and every few minutes); notifications go out only on state changes. Agent-maintained todo lists are being dropped (Amp removed them Jan 2026; Claude Code disables them on newer models) and general loop heuristics are fragile (OpenHands' own issues: false positives on polling, dead checks, wrong cause). The user wants all useful signals but explicitly no over-engineering and no brittle, hard-to-enforce heuristics.

Decisions: epic of 3 slices (user chose 2026-12-17). Out of scope: agent-written todo lists, general loop heuristics (repeated tool calls, edit ping-pong), periodic progress pings, any automatic stop based on a progress signal.

References: https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents, https://code.claude.com/docs/en/agent-view, https://github.com/OpenHands/software-agent-sdk/issues/7082, https://ampcode.com/news/todos-are-done
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A running lifecycle task shows facts-based progress on its own row and rolled up to its lead, epic panel and sidebar
- [x] #2 A running task shows a short line saying what it is currently doing
- [x] #3 No progress signal stops or changes a run automatically
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
All three slices merged into jk. TASK-435.1 (PR #179): a lifecycle task's status line shows time in stage, scenarios passing with age, last commit, gate tries, quiet time and a narrow repeated-failure note. TASK-435.3 (PR #181): each thread's sidebar row shows a 'what it is doing now' line, model-free while running plus a small-model summary at run end and every 3 minutes; the excerpt sent to the model leaves out user text and tool input and redacts secrets. TASK-435.2 (PR #182): the progress line rolls up to the lead's sidebar row and each running subtask in the epic panel, with a mark for the repeated-failure note; display decisions live in the shared Rust core per the client-core rule. No signal stops or changes a run.
<!-- SECTION:FINAL_SUMMARY:END -->
