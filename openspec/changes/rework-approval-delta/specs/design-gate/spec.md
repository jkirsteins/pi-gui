## ADDED Requirements

### Requirement: Reopening an approved spec needs a reason

When the lead moves a task back to discuss or design while the task holds the fingerprint of an approved spec, the system SHALL refuse the move unless `set_stage` carries a non-empty `reason`. The system SHALL keep that reason in the task state as `reworkReason` until the user approves a design again. A task without an approved spec SHALL still move back without a reason.

#### Scenario: Going back to design after approval

- **WHEN** the user approved a task's design, the task is in build, and the lead calls `set_stage` with stage "design" and no reason, then calls it again with the reason "Review found a missing case"
- **THEN** the first call is refused, its reply asks for a reason, and the task stays in build with its approved fingerprint
- **AND** a call with stage "discuss" and no reason, made while the task is in build, is refused the same way
- **AND** the second call moves the task to design, the task state has `reworkReason` "Review found a missing case" and no approved fingerprint, and the copy of the approved specs is still on disk
- **AND** a moment later, a call with stage "design" and no reason, made while the task is already in design, is accepted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "going back to design after approval needs a reason and keeps the approved copy"`

### Requirement: Each approval keeps a copy of the approved specs

On each approval, the system SHALL save the change's specs to `.pi/task/approved/<change>/specs/`, replacing any earlier copy. The copy SHALL hold, as plain files, the texts of the spec files that the request showed; the design check, the request and the copy SHALL use one reading of the change. When a spec file changed after that reading, or the copy or the task state cannot be saved, the system SHALL keep the task in its stage, keep the earlier copy whole, and say why.

#### Scenario: A second approval replaces the copy

- **WHEN** the user approves a design with the capabilities "greeting" and "farewell", the lead goes back to design with a reason, the designer deletes "farewell" and edits "greeting", and the user approves again
- **THEN** after the first approval `.pi/task/approved/<change>/specs/` holds both spec files with the same text as the change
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

### Requirement: A re-approval request shows why and what changed

When a copy of approved specs exists for the task's change, the system SHALL title the approval request "Approve design: <task> (changed since approval)". The message SHALL start with the stored reason and the list of changes, before the usual summary. A first tab "Changes" SHALL carry the same, followed by the usual tabs. Approving SHALL clear the stored reason.

#### Scenario: Re-approval after a reopen

- **WHEN** the user approved a design, the lead went back to design with the reason "Review found a missing case", the designer added a scenario, and the lead calls `set_stage` with stage "build"
- **THEN** the card's title is "Approve design: <task> (changed since approval)"
- **AND** its message starts with "**Why it changes**", then the reason, then "**What changed since you approved it**" and an entry for the added scenario, and ends with the usual summary of the change
- **AND** its first tab is "Changes", whose outline's first group is "Why it changes" with the reason as its text, and its other tabs equal the usual tabs of the change
- **AND** after the user confirms, the task is in build and its state has no `reworkReason`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-rework.test.ts "a re-approval asks with the reason and the changes before the usual tabs"`

### Requirement: Changes are marked per requirement and scenario

The system SHALL compare the approved copy with the current specs, matching requirements and scenarios by name and ignoring whitespace. It SHALL mark each new, gone or different one "Added", "Removed" or "Changed", with the matching tone, and show a changed text as a `diff` block. A requirement's delta section (ADDED, MODIFIED or REMOVED) SHALL count as part of it. It SHALL leave out unchanged ones, and say so plainly when nothing changed.

#### Scenario: Added, removed and changed requirements and scenarios

- **WHEN** the approved copy and the current specs differ like this: one requirement is new, one is gone, one has a new SHALL text, one keeps its text but has one new, one gone and one edited scenario, one differs only in line breaks and spaces, and one is the same
- **THEN** the outline's items are the new requirement marked "Added", the edited requirements marked "Changed", and the gone requirement marked "Removed", each with the matching tone
- **AND** the requirement with a new SHALL text has a `diff` block with the old line starting with "-" and the new line starting with "+"
- **AND** the requirement with edited scenarios has exactly three details: the new scenario marked "Added", the edited one marked "Changed" with a `diff` block, and the gone one marked "Removed"
- **AND** neither the requirement that differs only in whitespace nor the same requirement appears in the outline or in the markdown
- **AND** the markdown lists the same entries as lines such as "- Added requirement: <name>" and "  - Changed scenario: <name>"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "the changes mark requirements and scenarios as added, removed or changed"`

#### Scenario: A requirement's delta section counts

- **WHEN** the approved copy and the current specs differ like this: "Moved" sits under ADDED in the copy and under MODIFIED now, with the same text and scenarios; "Reworded" sits under MODIFIED in the copy and under ADDED now, with a new SHALL text; "Dropped" is new and sits under REMOVED; "Kept" sat under REMOVED in the copy and is gone now
- **THEN** "Moved" is marked "Changed" with the tone `changed`, its text is exactly "Moved from ADDED to MODIFIED.", and it has no details
- **AND** "Reworded" is marked "Changed", and its text is "Moved from MODIFIED to ADDED.", a blank line and a `diff` block
- **AND** "Dropped" is marked "Removed" with the tone `removed`, and its text starts with "New under REMOVED: this change now deletes it."
- **AND** "Kept" is marked "Changed" with the tone `changed`, its text is exactly "No longer under REMOVED: this change no longer deletes it.", and it has no details
- **AND** the markdown has each of these notes as an indented line under its requirement's line, for example "- Removed requirement: Dropped" followed by "  New under REMOVED: this change now deletes it."
- **AND** in a second capability, "Wave" moved from ADDED to a section headed `## Removed Requirements` is marked "Changed" with "Moved from ADDED to REMOVED.", and a new bulleted removal line ``- `### Requirement: Legacy` `` is marked "Removed" with "New under REMOVED: this change now deletes it."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "a requirement's delta section counts in the comparison"`

#### Scenario: Nothing changed in the requirements

- **WHEN** the approved copy and the current specs have the same requirements and scenarios, and the reason is "Only the design changed"
- **THEN** the "Changes" tab's markdown and the start of the message say "No requirement or scenario changed since you approved it."
- **AND** the tab's outline has exactly two groups and no items: "Why it changes" with the reason, and "What changed" with that sentence
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/design-changes.test.ts "a reopened spec without requirement or scenario changes says so"`
