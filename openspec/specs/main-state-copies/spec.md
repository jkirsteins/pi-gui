# main-state-copies Specification

## Purpose

TBD - created by archiving change share-orchestration-children-in-state-copies. Update Purpose after archive.

## Requirements

### Requirement: State copies share the orchestration children

The main process SHALL share the existing orchestration child list and child objects in every copy of its state. It SHALL NOT deep-copy them. Every other state field keeps its deep copy.

#### Scenario: The orchestration state view shares the children

- **WHEN** the orchestration state view is built from a state that holds 3 children
- **THEN** the view's children list is the same array as the state's list, and each child is the same object as in the state
- **AND** the app store builds the view it gives the orchestration owner with this function, and deep-copies the children nowhere
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-copies.spec.ts -g "the orchestration state view shares the children"`

#### Scenario: The view takes under 2 ms with 270 real-size children

- **WHEN** the state holds 270 children of at least 14 MB in total, mostly evidence, and no workspaces, and the orchestration state view is built 7 times
- **THEN** the median time to build the view is under 2 ms
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-copies.spec.ts -g "the view takes under 2 ms with 270 real-size children"`

#### Scenario: A whole-state copy shares the children and copies the rest

- **WHEN** a whole-state copy is made of a state that holds 3 children and 1 workspace
- **THEN** the copy's children list is the same array as the state's list, and each child is the same object as in the state
- **AND** the copy's workspaces list is a different array from the state's list and deep-equals it
- **AND** the app store makes every whole-state copy with this function, and calls `structuredClone` on the whole state nowhere
- **AND** the app store makes exactly 20 whole-state copies of `this.state`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-copies.spec.ts -g "a whole-state copy shares the children and copies the rest"`
