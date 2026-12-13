---
id: TASK-330
title: >-
  Unit test: local image MIME type comes from the file signature, not the
  extension
status: To Do
assignee: []
created_date: '2026-12-11T16:18:51Z'
updated_date: '2026-12-13T17:36:55Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/91
  - apps/desktop/tests/unit/local-images.spec.ts
priority: low
type: chore
ordinal: 360000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #91 (OpenSpec change `inline-local-images`, task "Inline screenshots").

The `pi-gui-local-image://` scheme handler serves a local file only when its extension and byte signature both name an allowed image type. The design says the response MIME type comes from the signature. `apps/desktop/tests/unit/local-images.spec.ts` (around line 38) only uses fixtures whose extension matches their content. So it cannot tell signature-derived MIME from extension-derived MIME after validation.

Add a fixture that is a real PNG with an allowed `.jpg` suffix. Assert the served MIME type, or that it is refused, whichever matches the design's rule.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The unit test fails if the handler derives the MIME type from the file extension instead of the byte signature
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:55Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
