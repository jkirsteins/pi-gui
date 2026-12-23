## ADDED Requirements

### Requirement: Lint finishes and finds no errors

`pnpm lint` SHALL run ESLint with a heap of 8192 MB, so that it does not run out of memory on a machine with at least 16 GB of memory. It SHALL report no errors and no warnings.

#### Scenario: pnpm lint passes

- **WHEN** `pnpm lint` runs at the root of the repository with dependencies installed
- **THEN** ESLint finishes without running out of memory, reports no problems, and the command exits 0
- **Verified by:** `pnpm lint`

### Requirement: The renderer changes app state only through the action helper

Renderer code SHALL call every desktop API method that returns `Promise<DesktopAppState>` only inside the `run` function of a state action request, outside `apps/desktop/src/app/actions/`. This includes `clearAnsweredComposerDraft`.

#### Scenario: The action helper guard passes

- **WHEN** the guard test "the renderer calls main for app state only through the action helper" scans `apps/desktop/src`
- **THEN** it finds no call that bypasses the action helper, and the test passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/check-action-helper.test.mjs "the renderer calls main for app state only through the action helper"`

### Requirement: The desktop declares no type of the generated remote protocol

No desktop source file SHALL declare a type with the name of a type exported by `crates/pi-remote-protocol/generated/pi-remote-protocol.ts`. The guard's fixture for a copied shape SHALL match a shape that the generated file has today.

#### Scenario: The remote protocol type guards pass

- **WHEN** the guard tests in `scripts/remote-protocol-types.test.mjs` run
- **THEN** "the desktop uses only the generated protocol types", "no desktop file hand-copies a generated protocol shape" and "a copy with quoted keys counts as a copy" all pass
- **Verified by:** `node --test scripts/remote-protocol-types.test.mjs`

### Requirement: Atomic writes stay in their owner modules

Only the registered owner modules SHALL use `writeFileAtomicQueued`. The worktree tracking store, `apps/desktop/electron/platform/worktrees/worktree-tracking.ts`, SHALL be one of them, because it owns `tracked-worktrees.json`.

#### Scenario: The state owner guard passes

- **WHEN** the guard test "reviewed marks, checkpoint storage and atomic writes stay in their owner modules" scans the desktop and package sources
- **THEN** it finds no use of `writeFileAtomicQueued` outside a registered owner, and the test passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs scripts/state-owner-boundary.test.mjs "reviewed marks, checkpoint storage and atomic writes stay in their owner modules"`
