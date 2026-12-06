---
id: TASK-116
title: >-
  Implementer keeps working to the end, and the lead picks effort by a written
  rule
status: In Progress
assignee: []
created_date: '2026-12-06T18:22:47Z'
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
- [ ] #1 implementer.md tells the implementer to keep working until every scenario in its brief passes and is pushed, and to stop early only when it cannot go on without the lead or before a risky step, reporting to the lead when it does
- [ ] #2 lead.md gives an effort rule: medium by default, low for mechanical work, high only after a gate failure or early stop caused by skipped work or when the brief leaves real design decisions, xhigh never on a first attempt
- [ ] #3 lead.md tells the lead to state the reason in the brief for any implementer effort other than medium
- [ ] #4 Each criterion has a named test in plugins/lifecycle/test/prompts.test.ts
<!-- AC:END -->
