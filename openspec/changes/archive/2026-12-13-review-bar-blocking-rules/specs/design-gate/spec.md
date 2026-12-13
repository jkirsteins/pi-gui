## ADDED Requirements

### Requirement: A Spec change needs a review bar

The review bar is the text under the `## Review bar` heading of `design.md`, up to the next `## ` heading, matched in any letter case. The system SHALL refuse to start building a Spec task when the review bar is missing or blank. The failure SHALL name `design.md` and `## Review bar`. The script gate of `amend_contract` SHALL NOT need a review bar, so older tasks can still amend.

#### Scenario: A missing or blank review bar blocks the gate

- **WHEN** the design gate runs three times for a valid change whose scenarios all have checks: with no `design.md`; with a `design.md` that has a `## Decisions` section and no `## Review bar` section; and with a `design.md` whose `## Review bar` heading is followed directly by a `## Decisions` heading
- **THEN** each run fails with one failure, and that failure names `design.md` and `## Review bar`
- **AND** when the `design.md` has a `## review bar ` heading (lower case, with a trailing space) followed by the line "Logic only.", the gate passes
- **AND** the script gate in the form that `amend_contract` runs passes for the change with no `design.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails without a review bar and passes with one"`

### Requirement: The approval request shows the review bar

The system SHALL show the change's review bar, whole, in the request to approve a design. It SHALL come under the heading "Review bar", after the "What changes" section and before the acceptance criteria.

#### Scenario: The summary shows the review bar

- **WHEN** a change has a proposal with a "What Changes" section, one scenario, and a `design.md` whose `## Review bar` section holds "Logic and state only. Rendering is not verified." and is followed by a `## Decisions` section holding "Use a map."
- **THEN** the approval summary contains "**Review bar**" followed by "Logic and state only. Rendering is not verified."
- **AND** that text comes after the What Changes text and before "**Acceptance criteria**"
- **AND** the summary does not contain "Use a map."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval summary shows the review bar between what changes and the acceptance criteria"`

### Requirement: The approved contract includes the review bar

The system SHALL compute a Spec contract's fingerprint from its delta specs and its review bar, ignoring whitespace. The rest of `design.md` SHALL NOT count. Without a review bar, the fingerprint SHALL be the hash of the delta specs alone, as before. The approved copy SHALL also hold the review bar. So the pr gate, the monitor gate and `amend_contract` treat a review bar edit like a spec edit.

#### Scenario: An edit to the review bar after approval is detected

- **WHEN** the fingerprint is taken of a change with one capability `a` and a `design.md` with a `## Review bar` section and a `## Decisions` section
- **AND** a word in the Decisions section changes, and the line breaks and spaces of the review bar change
- **THEN** the fingerprint stays the same
- **AND** when one word of the review bar changes, the fingerprint differs, and the build gate given the earlier fingerprint fails with a failure that says the contract changed after the design was approved
- **AND** for the same change with no `design.md`, and with a `design.md` that has no `## Review bar` section, the fingerprint is the SHA-256 hex digest of "specs/a/spec.md", a newline, the spec text with each run of whitespace made one space and the ends trimmed, and a newline
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "the fingerprint covers the review bar and nothing else in design.md"`

## MODIFIED Requirements

### Requirement: A change above the size threshold needs a size note

The size threshold is the constant `SIZE_NOTE_THRESHOLD` in `plugins/lifecycle/src/gates.ts`, now 12. The system SHALL refuse to start building when the change has more scenarios than the threshold and its `design.md` has no `## Size` section. The failure SHALL give the scenario count and ask for a `## Size` section that justifies one change or proposes epic slices. With the section, or at or below the threshold, this check SHALL pass.

#### Scenario: Above the threshold without a size note fails

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios, each with a check, and a `design.md` with a review bar and no `## Size` section
- **THEN** the gate fails with one failure that gives that count, names the threshold, and asks for a `## Size` section in `design.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails above the size threshold when design.md has no Size section"`

#### Scenario: A size note, or a change at the threshold, passes

- **WHEN** a valid change has `SIZE_NOTE_THRESHOLD` + 1 scenarios and a `design.md` with a review bar and a `## Size` section, or has `SIZE_NOTE_THRESHOLD` scenarios and a `design.md` with a review bar and no `## Size` section
- **THEN** the gate passes
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes above the size threshold with a Size section, and at the threshold without one"`
