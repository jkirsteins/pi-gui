---
id: TASK-473.33
title: >-
  Composer send test seeds a model the app no longer offers: 9 of 14 tests fail
  on jk
status: Done
assignee: []
created_date: '2026-12-27T21:05:48Z'
updated_date: '2026-12-30T02:53:58Z'
labels:
  - desktop
  - testing
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 729000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.12 implementer (PR #287). apps/desktop/tests/core/composer-responsive-actions.spec.ts fails 9 of 14 tests locally on jk without any change. It seeds the models openai/gpt-5 and gpt-4o, but the thread comes up on openai:gpt-6.2-sol and shows "Selected model unavailable", so Send stays disabled. With only the seeded model changed to gpt-6.2-sol, all 14 pass. No CI workflow on jk runs this test, so nobody noticed. This test guards the composer send rules (pending send, rollback, errors) that TASK-473.7 and TASK-473.6 change, so it must work before them. Also check whether an agent's PI_MODEL / PI_PROVIDER environment leaks into the test app, as the implementer saw.
Scope: make the test's seeded model match one the app offers (or seed it so the test does not depend on the current model list), so all 14 tests pass on jk.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The test does not depend on agent PI_* environment variables
- [x] #2 The shared test helper seeds a model the app offers, and the five failed-send tests and model-change-keeps-draft pass on jk
- [x] #3 composer-controls, enabled-model-globs, extensions and model-scope-toggle pass on jk
- [x] #4 Every test that remains in composer-responsive-actions.spec.ts passes on jk, and the five tests the user agreed to cut are gone with no spec or document pointing at them
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-28 from TASK-473.3: the cause is the shared desktop test helper, which seeds gpt-5 while the app comes up on openai:gpt-6.2-sol and treats it as unavailable, so Send stays off. It breaks five failed-send tests (all pass with the model changed) and probably model-change-keeps-draft (looks for a gpt-5 button). Fix it in the shared helper, not only in composer-responsive-actions.spec.ts, and run every desktop test that uses the helper.

2026-12-28 from TASK-349 (PR #289): with the seeded model changed to gpt-6.2-sol in apps/desktop/tests/helpers/electron-app.ts, these five pass: composer-draft-sync (2), composer-draft-flush "extension card button...", model-change-keeps-draft, extension-draft-actions. model-change-keeps-draft also needs its own names changed (the gpt-5 buttons and the /GPT-5/ menu entry). For AC #2: the helper already deletes PI_MODEL and PI_PROVIDER (INHERITED_APP_ENV_VARS), so they do not reach the test app. The edit was local and is not committed.

2026-12-28 from TASK-473.18 (PR #295): root cause confirmed. pi 1.12 no longer lists openai/gpt-5, which the shared fixture seeds. 16 more core tests fail for it: composer-controls, composer-responsive-actions, enabled-model-globs, extensions and model-scope-toggle. All 16 pass when the model is seeded. Likely fix: seed the model in the shared helper (call a seedGpt5Model helper inside seedAgentDir), or seed a model pi 1.12 lists. Run all five files plus the ones named above.

2026-12-29 from TASK-473.1: composer-draft-sync.spec.ts "a slow send that fails keeps its text and its error" and "a failed send keeps its text when its earlier draft save is still on the way" fail on jk: they time out waiting for Send to be enabled, likely because no usable model is set up. Same root cause as this task; include them in the fix and the run.

2026-12-29 from TASK-473.22 (PR #311): apps/desktop/tests/core/stop-running-prompt.spec.ts fails for the same cause ("Selected model unavailable"); it passed 3 of 3 with a temporary seeded model, not committed. PR #311 makes composer-responsive-actions.spec.ts and extension-draft-actions.spec.ts seed their own model.

2026-12-29 OpenSpec change: seed-usable-test-model. The user confirmed: the shared test setup defines its own GPT-5, and five low-value tests are cut (pending send /tree; pending send slash menu; rejected send keeps its text; newer rejected send after retyped text; the /tmp variant in stop-running-prompt). AC #1 therefore means: every remaining test in composer-responsive-actions.spec.ts passes (14 before the cut, 10 after). AC #2 is already met by INHERITED_APP_ENV_VARS in the launch helper.

2026-12-29: the acceptance criteria were renumbered after the scope change. In the notes above, the old AC #1 (all 14 tests) is now AC #4, and the old AC #2 (PI_* variables) is now AC #1.

2026-12-30: merged in PR #315 (merge commit 6c91e9117). The core test runs behind the acceptance criteria were done on the branch before the last merge of jk; GitHub CI passed on the merged code but does not run core tests. The count of tests left in composer-responsive-actions.spec.ts is 11, because PR #311 added one.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #315: https://github.com/jkirsteins/pi-gui/pull/315
<!-- SECTION:FINAL_SUMMARY:END -->
