# Spec Delta

## MODIFIED Requirements

### Requirement: Each approval keeps a copy of the approved specs

On each approval, the system SHALL save the change's specs to an approved copy in the lifecycle's task folder, replacing any earlier copy. The copy SHALL hold, as plain files, the texts of the spec files that the request showed; the design check, the request and the copy SHALL use one reading of the change. When a spec file changed after that reading, or the copy or the task state cannot be saved, the system SHALL keep the task in its stage, keep the earlier copy whole, and say why.

#### Scenario: A second approval replaces the copy

- **WHEN** the user approves a design with the capabilities "greeting" and "farewell", the lead goes back to design with a reason, the designer deletes "farewell" and edits "greeting", and the user approves again
- **THEN** after the first approval the approved copy holds both spec files with the same text as the change
- **AND** after the second approval it holds only the edited "greeting" spec, with the same text as the change, and no "farewell" folder
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "each approval saves a copy of the approved specs and replaces the last one"`

#### Scenario: The copy holds the text the card showed

- **WHEN** a capability's spec.md is a symbolic link and the user approves, and later the lead reopens the task, a capability with only REMOVED entries is added, and its reason is edited while the approval card is open
- **THEN** after the first approval the card's Specs tab shows the linked text, and the copy is a plain file with that text, and stays so after the link's target is edited
- **AND** the second call is refused with "The specs changed while the design was being approved", the task stays in design with its reason, and the copy is unchanged
- **AND** when a spec is edited during the design check and put back while the card is open, the card shows the text from before the edit, the task moves to build, and the copy holds that text
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "the approved copy holds the text the card showed"`

#### Scenario: A failed save changes nothing

- **WHEN** the user approves a reopened design, and either the new copy cannot be written, or an old copy left behind cannot be deleted, or the task state cannot be written
- **THEN** the reply says "The approved copy of the specs could not be saved" or "The task state could not be written", the task stays in design with its reason, and the copy from the earlier approval is still there with all its files
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "a failed save of the approved copy keeps the task in design with its previous copy"`

#### Scenario: A locked file in the earlier copy does not block approval

- **WHEN** a folder in the approved copy cannot be deleted, and the user approves a reopened design
- **THEN** the task moves to build and the copy holds the new texts
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "a locked file in the previous copy does not block the next approval"`
