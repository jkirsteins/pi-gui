# Tasks

## 1. Merge card in the lifecycle plugin

- [ ] 1.1 Write `plugins/lifecycle/test/lifecycle-merge-card.test.ts` with the four named tests from `specs/task-stages/spec.md` (fake `pi` with `sendMessage`, fake `ctx.ui.select` that records calls and lets the test answer, fake `gh` on `PATH`, as in `lifecycle-merge-ready.test.ts`); confirm they fail
- [ ] 1.2 Have `refreshMergeReady` also read the pull request `number` and return it with the readiness; keep `merge-ready.test.ts` and `lifecycle-merge-ready.test.ts` passing
- [ ] 1.3 In `lifecycle.ts`, raise the card from the `agent_settled` handler without awaiting it, send the `merge-approved` message on "Merge", and abort an open card from a new `agent_start` handler; the four tests from 1.1 pass

## 2. Lead instructions

- [ ] 2.1 Add the test "the lead treats the merge card as the go-ahead and does not ask in prose" to `plugins/lifecycle/test/prompts.test.ts`, then update the Monitor section of `plugins/lifecycle/prompts/lead.md`; the test passes and the other prompt tests still pass

## 3. In the app

- [ ] 3.1 Write `apps/desktop/tests/core/merge-card.spec.ts` as described in design.md (Decisions, End-to-end test) and make it pass with `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`
- [ ] 3.2 Run `node plugins/lifecycle/bin/check-specs.mjs` and `pnpm --filter ./plugins/lifecycle test`; both pass
