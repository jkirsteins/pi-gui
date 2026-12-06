# Tasks

## 1. The setup itself

- [x] 1.1 Write `plugins/lifecycle/test/lifecycle-setup.test.ts` with every scenario named in the `lifecycle-setup` spec for the setup and instruction-file requirements, using real git in temporary repositories and a stand-in `openspec` through `Exec`. Verify they fail before 1.2.
- [x] 1.2 Add `plugins/lifecycle/src/setup.ts`: preflight, `openspec init --tools none --no-animation`, the root `AGENTS.md` section between markers, the `CLAUDE.md` symlinks with paragraph merge, and the pathspec commit. Verify with `node --test plugins/lifecycle/test/lifecycle-setup.test.ts`.

## 2. The offer, the tool and the marker

- [x] 2.1 Write `plugins/lifecycle/test/lifecycle-setup-offer.test.ts` driving the real `lifecycle.ts` handlers with a fake pi (as `archive-offer.test.ts` does), covering every scenario of the thread, offer, acceptance and `lifecycle_setup` requirements. Verify they fail before 2.2.
- [x] 2.2 Add `plugins/lifecycle/prompts/no-lifecycle.md`. In `lifecycle.ts`, add the lifecycle-off prompt and status line, the awaited offer in `before_agent_start` with the decline kept in local git config, the shared role-assignment function, the fast-forward of an untouched worktree, and the `lifecycle_setup` tool. Verify with `node --test plugins/lifecycle/test/lifecycle-setup-offer.test.ts` and the existing `node --test plugins/lifecycle/test/*.test.ts`.

## 3. The real app surface

- [x] 3.1 Add `apps/desktop/tests/core/lifecycle-setup-offer.spec.ts` and its `test:core:lifecycle-setup-offer` script in `apps/desktop/package.json`, asserting the status dock text and the card's first option in a task-worktree thread of a git project without OpenSpec. Verify with `pnpm --filter @pi-gui/desktop run test:core:lifecycle-setup-offer`.
- [x] 3.2 Run `pnpm check` and confirm it passes.

## 4. Stop closes the setup card

- [x] 4.1 Add the test "stop closes the setup card without setting up or declining" to `apps/desktop/tests/core/lifecycle-setup-offer.spec.ts` and see it fail: press Stop while the card is open, then assert the card is gone, the run ended, no setup commit exists in the primary checkout and git config has no `lifecycle.setup` key.
- [ ] 4.2 In `packages/pi-sdk-driver`, make `cancelCurrentRun` resolve the session's pending dialog requests as cancelled and dismiss them in the renderer before awaiting `session.abort()`, with a driver test. Verify with the 4.1 test and `pnpm check`.
