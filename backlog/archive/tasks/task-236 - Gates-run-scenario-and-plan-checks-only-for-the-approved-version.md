---
id: TASK-236
title: Gates run scenario and plan checks only for the approved version
status: To Do
assignee: []
created_date: '2026-12-07T21:45:36Z'
updated_date: '2026-12-13T17:40:30Z'
labels:
  - lifecycle
  - plugin
dependencies: []
parent_task_id: TASK-305
priority: low
type: bug
ordinal: 243000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the build -> pr gate (and check_gate pr) runs every Verified by command even when no approval is stored, and still runs them after it has found that the specs or plan changed since approval. It also compares the fingerprint against a fresh read of the file instead of the version whose commands it runs. Same behaviour for Spec (buildToPr) and, since PR #54, Plan tasks. The gate still fails on a mismatch, so no unapproved change gets through, but unapproved commands do execute. Found by the PR #54 review.

Direction: parse once, fingerprint that snapshot, and refuse to run any command unless the snapshot matches the stored approval.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The pr gate runs no check command when no approval is stored or the approval does not match
- [ ] #2 The fingerprint compared is that of the exact text whose commands run
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:40:30Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
