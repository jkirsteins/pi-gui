---
id: TASK-63
title: >-
  Thread-title tests guard the fallback model IDs, the no-model branch and
  fallback thinking
status: To Do
assignee: []
created_date: '2026-12-06T10:56:35Z'
updated_date: '2026-12-13T17:26:45Z'
labels:
  - pi-sdk-driver
  - tests
  - threads
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/4
  - packages/pi-sdk-driver/src/thread-title-generator.ts
  - packages/pi-sdk-driver/test/thread-title-generator.test.mts
  - apps/desktop/tests/core/auto-title-fallback.spec.ts
priority: low
type: chore
ordinal: 62000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from TASK-58 (PR #4, change auto-title-fallback-model). The thread-title generator falls back to a fixed list of built-in models (anthropic/claude-haiku-5-5, openai/gpt-5.4-mini, google/gemini-flash-latest, github-copilot/claude-haiku-5.5) when the thread's model is unusable. Some of that behaviour has no test:

- The driver tests (packages/pi-sdk-driver/test/thread-title-generator.test.mts) define every fallback model in models.json, and a models.json entry resolves even when the ID is not in pi's catalog. So if a pi release drops one of the four IDs, nothing fails and that fallback silently disappears. The change's design.md wrongly claimed a test would catch this.
- No test covers "no model selected -> fallback list".
- No test covers "fallback runs with thinking off while a usable selected model keeps the thread's thinking level". The test models are reasoning:false, so the thinking level never shows in a request.
- apps/desktop/tests/core/auto-title-fallback.spec.ts calls seedAgentDir and then overwrites both files it wrote, so the call (and its enabledModels option) does nothing except create the directory.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test fails if any fallback model ID is missing from pi's built-in catalog
- [ ] #2 A test shows that with no selected model the title request goes to the first credentialed fallback
- [ ] #3 A test shows the fallback request carries no reasoning effort while a usable reasoning-capable selected model keeps the thread's thinking level
- [ ] #4 The redundant seedAgentDir call in auto-title-fallback.spec.ts is removed or made meaningful
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:45Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
