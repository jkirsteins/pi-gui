## 1. Share the children in state copies

- [ ] 1.1 Merge `origin/jk` into the branch. Write `apps/desktop/tests/unit/state-copies.spec.ts` with the 3 tests named in the spec, as described in `design.md` under Tests. Run it and see it fail.
- [ ] 1.2 Add `orchestrationStateView(state)` and `copyStateSharingChildren(state)` to `apps/desktop/electron/application/app-store-utils.ts`, exactly as described in `design.md`.
- [ ] 1.3 In `apps/desktop/electron/application/app-store.ts`, change the `orchestrationState` callback to `orchestrationState: () => orchestrationStateView(this.state)`, and replace all 18 `structuredClone(this.state)` calls with `copyStateSharingChildren(this.state)`. Leave the `workspaceState()` callback and every other `structuredClone` as they are.
- [ ] 1.4 Run the 3 `Verified by` commands, `pnpm typecheck`, `pnpm lint` and `pnpm format:check`. Commit this change folder with the code and push.
