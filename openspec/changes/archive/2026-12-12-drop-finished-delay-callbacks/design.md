## Context

`wrapMainIpcChannels` in `apps/desktop/tests/helpers/electron-app.ts` keeps one control per channel in `globalThis.__PI_TEST_IPC_INVOKE_CONTROL__`. A delay pushes a callback (clearTimeout + resolve) into `control.delayResolvers`. `clearSlowMainIpc` calls and empties that list.

## Decisions

- When the timer fires, remove that exact callback from `delayResolvers` (find it by identity and splice it out), then resolve.
- The test reads `delayResolvers.length` for the channel through `app.evaluate` in main.
- No new scenario for waking a pending delay on clear. The existing test "clearing the control frees a call that is still in its delay" in the same spec file already covers it and must keep passing.

## Spikes

- Ran `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-hook.spec.ts` after `pnpm install --frozen-lockfile` (the worktree had no node_modules). Result: 4 passed in 13.1s. The command shape works here.
