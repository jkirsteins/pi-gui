---
id: TASK-270
title: >-
  Verify the epic workflow after the runtime-process port: run its 8 scenario
  checks on jk and fix failures
status: Done
assignee: []
created_date: '2026-12-09T11:46:44Z'
updated_date: '2026-12-10T05:04:31Z'
labels:
  - orchestration
  - desktop
  - testing
dependencies:
  - TASK-219
priority: high
type: bug
ordinal: 279000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
PR #59 (TASK-219, epic workflow) was merged into jk on 2026-12-09 as merge commit ab55ad6a, at the user's explicit request, before its last code was verified.

What happened: jk had moved pi runtimes into a separate process. The implementer merged jk into the PR branch and ported the workflow tool (`propose_epic_plan`) to the new runtime in commit c3617c7b: a builtin in apps/desktop/electron/runtime/runtime-builtins.ts, a bridge in runtime-bridges.ts, a name in runtime-config.ts, and host handlers in main-host-handlers.ts. It pushed the port before testing. Its next run of the desktop e2e tests failed "before any workflow code runs", and the cause was not found before the merge. The 8 scenario checks in openspec/specs/epic-workflow/spec.md therefore have not passed on jk.

To do: run all 8 `Verified by` commands from openspec/specs/epic-workflow/spec.md on jk. Run the same e2e test on the commit before the merge (ab55ad6a^1) to tell whether a failure comes from the port or was already on jk. Fix what fails. Also check that two parallel `propose_epic_plan` calls still save only one workflow across the process boundary (addWorkflow must check and save with no await in between).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All 8 Verified by commands in openspec/specs/epic-workflow/spec.md exit 0 on jk
- [x] #2 Two parallel propose_epic_plan calls in one thread save exactly one workflow when the tool runs in the runtime process
- [x] #3 pnpm lint, pnpm check:architecture, pnpm typecheck and pnpm test:baseline pass on jk
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed in PR #65 (merged into jk as 731c2343), together with TASK-282. OpenSpec change verify-epic-workflow-runtime-port, now archived.

- The port itself was fine. The pre-merge e2e failure came from PI_GUI_PROCESS_ROLE=runtime leaking into the app under test. It failed the same way before the port, and jk commit 6194bdfd had already fixed it.
- pnpm lint failed on jk because the port merge left App.tsx at 1441 lines, over the 1440 limit. The schema-skew notice moved to apps/desktop/src/features/conversation/schema-skew-notice.tsx, and App.tsx is now 1425 lines. The limit is unchanged.
- Parallel calls: the guarantee already held. A new e2e test, "two parallel plan calls in one thread save one workflow", now proves it across the runtime process boundary. It fails if the check is removed from addWorkflow or an await is put between the check and the save.
- All 10 epic-workflow Verified by commands (the 8 old ones plus 2 new) exit 0. pnpm lint, check:architecture, typecheck and test:baseline (746 passed) exit 0.
<!-- SECTION:FINAL_SUMMARY:END -->
