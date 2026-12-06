## 1. Reviewer model and fallback

- [ ] 1.1 Write the failing tests in `plugins/lifecycle/test/roles.test.ts` (rename the model and bridge tests to the new names, add the fallback table test) and new `plugins/lifecycle/test/lifecycle-model-fallback.test.ts`
- [ ] 1.2 Set the reviewer to `openai-codex/gpt-6.2-sol`, effort high, fallback `claude-bridge/claude-opus-5-5` in `plugins/lifecycle/roles.json`; extend `RoleTable` and `resolveRole` in `src/roles.ts` with the optional fallback
- [ ] 1.3 Try the fallback in `assignRole` in `extensions/lifecycle.ts`, send the displayed fallback message, and block with both models named when both fail

## 2. Draft until reviewed

- [ ] 2.1 Write the failing gate tests in `plugins/lifecycle/test/gates.test.ts`
- [ ] 2.2 Add `reviewEntry` and `monitorEntry` to `src/gates.ts` and use them for the review and monitor stages in `extensions/lifecycle.ts`

## 3. Instructions

- [ ] 3.1 Write the failing prompt tests in `plugins/lifecycle/test/prompts.test.ts`
- [ ] 3.2 Update `prompts/lead.md`: the PR stage keeps the draft; the Review end runs archive, push, `gh pr ready`, then `set_stage monitor`; pass a reviewer fallback on to the user
- [ ] 3.3 Update `prompts/reviewer.md`: pin the head SHA, edit only the review log, state run or reasoned per BLOCKING finding, report the fallback model

## 4. Sidebar model mark

- [ ] 4.1 Write the failing unit test `apps/desktop/tests/unit/model-mark.spec.ts` and add `apps/desktop/src/features/threads/model-mark.ts`
- [ ] 4.2 Carry the last `model_change` provider in the session catalog entry (`packages/catalogs`, `packages/pi-sdk-driver/src/session-supervisor.ts`) and fall back to it in the desktop session record
- [ ] 4.3 Render the mark on child rows in `sidebar.tsx` with styles
- [ ] 4.4 Add `apps/desktop/tests/core/sidebar-model-mark.spec.ts` and the `test:core:sidebar-model-mark` script; make both scenarios pass on the real Electron surface

## 5. Checks

- [ ] 5.1 Run every scenario's Verified-by command and the repository baseline checks (`docs/ci-baseline.md`), commit and push after each passing group
