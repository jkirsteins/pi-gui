---
id: TASK-422
title: Implementer at low effort first, retry at high after a failed gate or CI run
status: To Do
assignee: []
created_date: '2026-12-16T12:08:41Z'
updated_date: '2026-12-16T12:12:32Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
priority: low
type: enhancement
ordinal: 516000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: token-cost review on 2026-12-16 (lead thread "are-we-wasteful-wi-5f2560"). The implementer runs on claude-bridge/claude-sonnet-5-5 at medium effort and is about a quarter of Claude plan spend. Anthropic's 2026 cost guide reports that running at low effort and re-running failures at high gives "about 40% lower cost... at the same pass rate", provided there is a reliable failure signal. Source: https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence.

The lifecycle already has failure signals: every scenario has a "Verified by" command, the pr gate runs them, and CI runs on every push. Today lead.md's effort rule picks medium by default and allows high only after a worker skipped work (with a Reason: line).

Idea: default the implementer brief to low, and when the pr gate or CI fails on an implementer's work, raise effort to high for the retry. Open questions: whether the retry raises effort on the same implementer thread (one implementer per task is enforced) or needs per-message effort; how this interacts with the existing Reason: rule and the 3-attempt cap; whether low effort raises the failure rate enough to erase the saving. Measure before and after with the thread logs (usage per assistant turn is in ~/.pi/agent/sessions/*.jsonl).

Deferred from the change that lowers lead and designer effort to medium, moves the babysitter to Sonnet and moves Task state out of the system prompt.

Related tasks: TASK-181 (per-role model and effort override in Settings), TASK-398 (enforce the 3-attempt caps in code).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The implementer starts at low effort by default and a retry after a failed pr gate or CI run uses high effort
- [ ] #2 A before and after comparison of implementer tokens per merged task and gate failure rate is recorded in the task notes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-16T12:12:32Z

---

Moved into epic TASK-423 as TASK-423.5.

---
<!-- COMMENTS:END -->
