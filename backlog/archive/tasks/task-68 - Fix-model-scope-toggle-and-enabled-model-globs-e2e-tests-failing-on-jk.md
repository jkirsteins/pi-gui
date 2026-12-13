---
id: TASK-68
title: Fix model-scope-toggle and enabled-model-globs e2e tests failing on jk
status: Done
assignee: []
created_date: '2026-12-06T11:12:06Z'
updated_date: '2026-12-13T17:13:38Z'
labels:
  - tests
milestone: m-1
dependencies: []
priority: medium
type: bug
ordinal: 67000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while implementing TASK-54 (2026-12-06). On the TASK-54 baseline commit 49429619 (jk plus the OpenSpec proposal only), these core-lane tests fail:
- apps/desktop/tests/core/model-scope-toggle.spec.ts:19, at line 78: getByRole('switch', { name: 'Enable openai/gpt-4-turbo' }) is not found in Settings > Models.
- apps/desktop/tests/core/enabled-model-globs.spec.ts:13, same kind of failure.

This looks like the test fixtures expect a model that the current model catalog no longer lists. Because of this failure, TASK-54's one-line change in model-scope-toggle.spec.ts (project picker button text at about line 108) was never exercised.

Also seen in the same 34-minute full test:e2e:core run: 5 tests failed with "app did not finish closing within 30 s" (composer-draft-flush x2, integrated-terminal oversized paste, new-thread-auto-title "later sends", new-thread-composer onboarding notice). All of them passed when re-run on their own. These may be flaky in long runs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 model-scope-toggle.spec.ts and enabled-model-globs.spec.ts pass in the core lane on jk
- [ ] #2 The cause of the quit timeouts in long test:e2e:core runs is identified or a follow-up task is filed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Done on jk: model-scope-toggle and enabled-model-globs specs now use openai/gpt-4.1 (fixed by TASK-232 fix-desktop-core-suite).
<!-- SECTION:NOTES:END -->
