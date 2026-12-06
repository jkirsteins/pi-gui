---
id: TASK-116
title: >-
  Implementer keeps working to the end, and the lead picks effort by a written
  rule
status: Done
assignee: []
created_date: '2026-12-06T18:22:47Z'
updated_date: '2026-12-06T19:37:29Z'
labels:
  - lifecycle
milestone: m-1
dependencies: []
references:
  - plugins/lifecycle/prompts/implementer.md
  - plugins/lifecycle/prompts/lead.md
  - plugins/lifecycle/roles.json
priority: medium
type: enhancement
ordinal: 116000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: Anthropic's Sonnet 5.5 guidance says that at low and medium effort, agentic coding runs "sometimes check in before the work is done" and stop after one part of a multipart task. Our implementer runs Sonnet 5.5 at medium. A worker that stops early without reporting leaves the lead idle (see TASK-22 incidents). Separately, the lead chooses implementer effort with one line ("Choose the effort from the difficulty of the work") and no rule; past briefs went to high for some tasks without a stated reason.

Sources (fetched 2026-12-06):
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5 ("Calibrate effort", "Steer initiative and scope": start at medium for well-specified agentic coding, high for harder or longer; suggested keep-working system prompt line)
- https://platform.claude.com/docs/en/build-with-claude/effort
- https://claude.com/blog/claude-model-and-effort-level-in-claude-code (use the default effort; raise effort when the model skipped work, switch model when it was wrong despite full context)

Scope: plugins/lifecycle/prompts/implementer.md gets a keep-working instruction; plugins/lifecycle/prompts/lead.md gets an effort rule for implementers. Role table (roles.json) unchanged. TASK-22 (PR #21) is the app-side fix for unreported child runs and is out of scope here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 implementer.md tells the implementer to keep working until every scenario in its brief passes and is pushed, and to stop early only when it cannot go on without the lead or before a risky step, reporting to the lead when it does
- [x] #2 lead.md gives an effort rule: medium by default, low for mechanical work, high only after an earlier worker failed a gate or stopped early because it skipped work, xhigh only after high failed the same way; never for difficulty or open design up front
- [x] #3 The lifecycle plugin refuses a brief whose effort is above its role's default unless the line after the header is Reason: <text>, blocking the thread like any bad brief
- [x] #4 Each criterion has named tests in plugins/lifecycle/test/prompts.test.ts or plugins/lifecycle/test/assign.test.ts
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: implementer-effort-rules (worktree why-are-we-running-2d1534).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #23 (merge commit 6c6a8813). The implementer prompt now tells it to keep working until every scenario passes and is pushed. The lead's effort rule: medium by default, low for mechanical work, high or xhigh only after a worker skipped work. The lifecycle plugin refuses a brief whose effort is above its role's default unless a `Reason:` line follows the header. Follow-ups: TASK-124 (lead.md indent), TASK-125 (babysitter prompt effort rule), TASK-123 (baseline failures on jk).
<!-- SECTION:FINAL_SUMMARY:END -->
