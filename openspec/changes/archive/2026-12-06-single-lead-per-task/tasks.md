# Tasks

## 1. pi-gui passes the parent flag

- [ ] 1.1 Write `apps/desktop/tests/unit/child-parent-flag.spec.ts` with "a created child thread gets the parent session flag" and "reopened sessions get the parent flag only when they are children and the lifecycle is on". Verify: they fail before 1.2.
- [ ] 1.2 Add the flag helper (design.md decision 2) and use it in `extensionFlagValuesForSession` (`apps/desktop/electron/application/app-store.ts`) and in child creation (`apps/desktop/electron/orchestration/app-store-orchestration.ts`), gated on `pi-gui-lifecycle` being enabled (decision 3). Verify: both unit tests pass.

## 2. Lifecycle: a child is never a lead

- [ ] 2.1 Add the four tests named in `specs/role-models/spec.md` under "A child thread is never a lead" to `plugins/lifecycle/test/lifecycle-role-recovery.test.ts` (the fake pi needs `registerFlag`, `getFlag` and the `set_stage` tool). Verify: they fail before 2.2.
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, register `pi-gui-parent-session` (string) and apply design.md decision 4 in the `input` handler. Verify: every test in `lifecycle-role-recovery.test.ts` passes.

## 3. Unbriefed children are refused

- [ ] 3.1 In `plugins/lifecycle/test/lifecycle-workers.test.ts`, replace "a child thread without a brief, or outside a task worktree, is not checked" with "a child thread without a brief is refused in a task worktree" and "a child thread outside a task worktree is not checked", then make `createDecision` in `src/workers.ts` block a prompt with no brief (design.md decision 5). Verify: `lifecycle-workers.test.ts` passes.

## 4. Real app

- [ ] 4.1 Write `apps/desktop/tests/core/child-parent-flag.spec.ts`, "a child thread reads its parent session id, also after a restart". Use a scripted provider whose parent turn calls `create_child_thread` with an implementer brief, and a test extension that registers `pi-gui-parent-session` and records `getFlag` for each session. Restart the app and message the child again. Verify: the test passes.

## 5. Whole suite

- [ ] 5.1 Run `pnpm --dir plugins/lifecycle test`, every scenario check of this change, and `pnpm check`. Verify: all pass.
