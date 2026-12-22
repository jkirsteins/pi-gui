## MODIFIED Requirements

### Requirement: Children in an older ui-state.json move into the child store

When `ui-state.json` holds `orchestrationChildren`, startup SHALL write each child whose id is not yet in the child store into the store, and only after that SHALL write `ui-state.json` without the field. It SHALL first keep the exact old bytes as `ui-state.pre-child-store.<id>.json`. When a child id is in both places, the child store SHALL win. `ui-state.json` SHALL keep version 19.

#### Scenario: Children in an older ui-state file move into the child store

- **WHEN** the user data holds a pretty-printed version 19 `ui-state.json` with a draft and three orchestration children A, B and C, where A has the goal "Legacy goal", and the child store already holds A with the goal "Stored goal"; the app starts once while the child store folder is read-only; then the folder is made writable, and the app starts, quits and starts again
- **THEN** the read-only start shows a startup diagnostic that the legacy UI state could not be fully migrated, `ui-state.json` still equals the seeded bytes, and no `ui-state.pre-child-store.*.json` file exists
- **AND** after the first writable start `ui-state.json` is version 19, has the draft and has no `orchestrationChildren` field, and the child store holds files for A, B and C
- **AND** exactly one `ui-state.pre-child-store.*.json` file exists and its bytes equal the seeded `ui-state.json`
- **AND** after the restart main's child records, read through the main-process test hook, hold exactly A with the goal "Stored goal" and B and C with their seeded goals, and the draft is restored
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:ui-state-persistence --grep "children in an older ui-state file move into the child store"`
