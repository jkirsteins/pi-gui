## ADDED Requirements

### Requirement: A change above the size threshold needs a size note

The size threshold is the constant `SIZE_NOTE_THRESHOLD` in `plugins/lifecycle/src/gates.ts`, now 12. The system SHALL refuse to start building when the change has more scenarios than the threshold and its `design.md` has no `## Size` section. The failure SHALL give the scenario count and ask for a `## Size` section that justifies one change or proposes epic slices. With the section, or at or below the threshold, this check SHALL pass.

#### Scenario: Above the threshold without a size note fails

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios, each with a check, and no `design.md`
- **THEN** the gate fails with one failure that gives that count, names the threshold, and asks for a `## Size` section in `design.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails above the size threshold when design.md has no Size section"`

#### Scenario: A size note, or a change at the threshold, passes

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios and a `design.md` with a `## Size` section, or has `SIZE_NOTE_THRESHOLD` scenarios and no `design.md`
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes above the size threshold with a Size section, and at the threshold without one"`

### Requirement: The checklist checks for redundant and unneeded scope

The design checklist SHALL include an item that fails when two scenarios prove the same behaviour, and an item that fails when a requirement or scenario does not serve the why the proposal states, such as one added for later, for a hypothetical need, or as an extension point.

#### Scenario: The checklist asks about redundant scenarios and scope beyond the why

- **WHEN** the design checklist is built
- **THEN** it contains the item "No two scenarios prove the same behaviour. A scenario whose WHEN and THEN only repeat another scenario's behaviour with different input fails this item."
- **AND** it contains the item "Every requirement serves the why the proposal states. A requirement or scenario added for later, for a hypothetical need, or as an extension point fails this item."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks about redundant scenarios and scope beyond the proposal's why"`
