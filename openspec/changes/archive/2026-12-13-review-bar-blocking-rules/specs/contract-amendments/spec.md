## ADDED Requirements

### Requirement: An amendment can change the review bar

`amend_contract` SHALL treat a change to the review bar as a change to the approved contract, also when no requirement or scenario changed. Its card SHALL show the old and the new review bar as a `diff` block under the heading "Review bar", in the message and as a group of the "Changes" tab. A confirmed card SHALL record the new fingerprint and save the new review bar in the approved copy.

#### Scenario: An amendment that changes only the review bar

- **WHEN** a Spec task with the change `greeting` and a `design.md` whose review bar is "Logic only." is approved through `set_stage` with stage build, and then set to review
- **AND** the designer changes the review bar to "Logic and rendering." and changes nothing else
- **AND** the lead calls `amend_contract` with a reason, and the user confirms the card
- **THEN** right after the approval, the fingerprint of the saved approved copy equals the approved fingerprint
- **AND** the reply does not say that there is nothing to amend
- **AND** the card's message contains "Review bar", a line that starts with "-" and contains "Logic only.", and a line that starts with "+" and contains "Logic and rendering."
- **AND** the outline of the card's "Changes" tab has a group titled "Review bar"
- **AND** after the confirm, the approved fingerprint, the fingerprint of the current change and the fingerprint of the saved approved copy are equal, and the stage is review
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "an amendment that changes only the review bar shows its diff and records it"`
