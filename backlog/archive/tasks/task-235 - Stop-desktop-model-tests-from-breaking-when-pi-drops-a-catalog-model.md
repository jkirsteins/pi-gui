---
id: TASK-235
title: Stop desktop model tests from breaking when pi drops a catalog model
status: To Do
assignee: []
created_date: '2026-12-07T18:03:19Z'
updated_date: '2026-12-13T17:34:18Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - apps/desktop/tests/core/enabled-model-globs.spec.ts
  - apps/desktop/tests/core/model-scope-toggle.spec.ts
priority: low
type: chore
ordinal: 242000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: enabled-model-globs.spec.ts and model-scope-toggle.spec.ts in apps/desktop/tests/core hard-code pi-ai catalog model ids. The pi-ai 1.8.0 bump (fab858c9) dropped openai/gpt-4-turbo, which broke both tests (found in TASK-232, change fix-desktop-core-suite, which switches them to openai/gpt-4.1). The next pi bump can break them the same way.

Idea: have these tests pick models from the installed catalog at runtime, or register their own test models, so they do not depend on which ids a given pi-ai release ships.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:18Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
