---
id: TASK-106
title: >-
  Spec fingerprint: do not collapse whitespace inside backtick spans such as
  Verified by commands
status: To Do
assignee: []
created_date: '2026-12-06T15:52:13Z'
updated_date: '2026-12-13T17:28:13Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: low
type: enhancement
ordinal: 106000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: review note on PR #12 (change drop-verifier-role, 2026-12-06). specFingerprint in plugins/lifecycle/src/gates.ts collapses every whitespace run with \s+, including inside backtick spans. So a "Verified by" command can change after approval without changing the fingerprint: `grep -q "TODO  later"` vs `grep -q "TODO later"`, or a normal space swapped for a no-break space. The spec allows whitespace edits, so this is not a bug in the change, but a check command's meaning can depend on whitespace inside quotes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Whitespace inside a backtick span in a delta spec changes the fingerprint
- [ ] #2 Blank lines, trailing spaces and line wrapping outside backtick spans still do not change it
- [ ] #3 Named tests in plugins/lifecycle/test/gates.test.ts cover both
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-11T13:18:12Z

---

Also raised in the PR #88 review (TASK-305.1), `plugins/lifecycle/src/gates.ts:27`: with `amend_contract`, a Verified by command changed only in whitespace (for example a meaning change like `exit 1` -> `exit  0` spacing variants) gets "nothing to amend", so it is not shown to the user or re-checked at once. The monitor gate still runs it on the final code.

---

author: backlog trim 2026-12-13
created: 2026-12-13T17:28:13Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
