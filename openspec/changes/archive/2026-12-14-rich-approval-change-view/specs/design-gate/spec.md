## ADDED Requirements

### Requirement: Changed texts carry their old and new text

In the "Changes" outline, the system SHALL give each changed requirement whose text differs, each changed scenario and the "Review bar" group a `change` with the old text as `before` and the new text as `after`. A requirement's note SHALL be the `note` of its `change`. The entry's `markdown` SHALL keep its `diff` block. Other entries SHALL have no `change`.

#### Scenario: Old and new texts beside the diff blocks

- **WHEN** after an approval, the requirement "Wording" gets a new SHALL text, the requirement "Cases" keeps its text but its scenario "Edited" gets a new THEN line and it gets a new scenario "New", the requirement "Reworded" moves from MODIFIED to ADDED with a new SHALL text, and the review bar changes
- **THEN** in the outline of the "Changes" tab, "Wording" has a `change` whose `before` and `after` are its old and new SHALL text, and its `markdown` is still the `diff` block
- **AND** the detail "Edited" has a `change` whose `before` and `after` are the old and the new text of the scenario
- **AND** "Reworded" has a `change` with the note "Moved from MODIFIED to ADDED." and its old and new SHALL text
- **AND** the group "Review bar" has a `change` with the old and the new review bar
- **AND** "Cases" and the detail "New" have no `change` key
- **AND** the message still lists "- Changed requirement: Wording" followed by a `diff` block with the old SHALL line after "-" and the new one after "+"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "changed texts carry their old and new text beside the diff block"`

### Requirement: Edits outside requirements are listed

The system SHALL compare each capability's text outside its requirements, such as its Purpose paragraph, ignoring whitespace. When it differs, the capability SHALL be listed in the "Changes" outline with that text's `diff` block as its `markdown` and with a `change`. The message, and the changes text of the amendment check, SHALL list it as "- Changed text outside requirements" and the `diff` block. The card SHALL then not say that nothing changed.

#### Scenario: Only the Purpose paragraph changed

- **WHEN** after an approval, only the Purpose paragraph of the capability "greeting" changes from "Greets people." to "Greets people warmly."
- **THEN** the outline of the "Changes" tab has a group "greeting" with no items, a `diff` block with "-Greets people." and "+Greets people warmly." as its `markdown`, and a `change` with these two texts
- **AND** the message has the line "**greeting**", the line "- Changed text outside requirements" and the `diff` block
- **AND** neither the message nor the tab says "No requirement or scenario changed since you approved it."
- **AND** the `gateText` that `amendmentChanges()` returns for the same task has the line "- Changed text outside requirements" right after "**greeting**", followed by the `diff` block
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "an edit to a capability's text outside requirements is listed"`
