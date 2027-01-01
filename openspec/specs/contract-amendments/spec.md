# contract-amendments Specification

## Purpose

Lets the task lead change an approved contract during review without leaving the review stage. Only the changes are checked, and the user approves them on a card that shows only the changes since approval.

## Requirements

### Requirement: The lead amends the contract in review

The system SHALL give the lead a tool, `amend_contract`, that records a change to an approved Spec contract and keeps the stage at review. It SHALL run the design script gate, a model check of the changes, and then the checks of added and changed scenarios only. A scenario whose mapped check changed counts as changed. It SHALL then always ask the user on a card cut to the changes since approval. Only a confirmed card SHALL record the amendment, and only if the contract did not change meanwhile.

#### Scenario: An amendment runs only the changed checks and asks with the changes

- **WHEN** a Spec task with the change `greeting` and three scenarios is approved through `set_stage` with stage build and then set to review, and the check of the third scenario is `exit 1`
- **AND** the designer changes only the command that `tasks.md` maps to the first scenario, to `test -f reworded`, deletes the second scenario and its mapping, adds a scenario "Wave on return" mapped to `test -f added`, and leaves the third as it was
- **AND** the lead calls `amend_contract` with a reason before the files `reworded` and `added` exist in the worktree
- **AND** after both files are created and every file is committed, the lead calls `amend_contract` with a reason twice, and the user declines the first card and confirms the second
- **AND** while the model check of the confirmed call runs, the saved copy of the approved specs is overwritten with the current delta spec
- **THEN** the first call shows no card, is refused, names `test -f reworded` and `test -f added`, and leaves the approved fingerprint and the saved copy unchanged
- **AND** the check `exit 1` of the unchanged third scenario never runs: no reply names the third scenario, and the confirmed call records the amendment
- **AND** `openspec validate greeting --strict` ran during each call
- **AND** both cards have the title "Approve design: <task name> (changed since approval)" and exactly one tab, "Changes", whose outline's first group is "Why it changes" with the reason
- **AND** each card's message starts with "**Why it changes**" and the reason, shows the first scenario's old command on a line starting with "-" and its new command on a line starting with "+", contains "Added scenario: Wave on return" and "Removed scenario: " with the second scenario's name, and contains neither the third scenario's name nor "Acceptance criteria"
- **AND** after the decline, the approved fingerprint and the saved copy are unchanged
- **AND** after the confirm, the approved fingerprint and the fingerprint of the saved copy are the fingerprint of the current contract, the stage is review, and the check ledger has passing entries for `test -f reworded` and `test -f added` with the tree hash of HEAD and no entry for `exit 1`

#### Scenario: A spec edited while the card is open is not approved

- **WHEN** the lead calls `amend_contract` for a reworded scenario, and a word in a delta spec is changed while the card is open, before the user confirms
- **THEN** the call is refused, says the specs changed while the card was open, and the approved fingerprint and the saved copy are unchanged

### Requirement: An independent check judges the amendment before the card

Before the card, the system SHALL put the amendment and the approved contract to a fresh model with a fixed checklist. It SHALL ask the design check's questions about checks, outcomes and scenarios that read as tests. It SHALL also ask whether each added or changed scenario serves the proposal, and whether one repeats an approved scenario with a weaker check. When the check does not pass, the system SHALL show no card, run no check, change nothing, and give the lead the findings.

#### Scenario: A failed amendment check shows no card

- **WHEN** the independent check of an amendment fails
- **THEN** the amendment is refused and the lead gets the findings
- **AND** no card is shown, no scenario check runs and the task state stays the same

#### Scenario: The check judges the amendment against the approved contract

- **WHEN** the independent check of an amendment runs
- **THEN** it sees the proposal, the approved scenarios with their checks, and the changes
- **AND** it asks whether an added or changed scenario is outside the proposal, repeats an approved one with a weaker check, or reads as a test

### Requirement: An untrusted amendment changes nothing

The system SHALL refuse `amend_contract` from any thread but the lead, at any stage but review, and in a Spec task when the saved copy of the approved specs is missing or does not match the approved fingerprint. A refused call SHALL change no task state, show no card and call no model. A refusal because of the saved copy SHALL tell the lead to call `set_stage` with stage design and a `reason`.

#### Scenario: Calls that cannot be trusted are refused

- **WHEN** a Spec task's design is approved through `set_stage` with stage build, and a delta spec is then edited
- **AND** `amend_contract` is called by a designer thread at stage review, by the lead at stage pr, by the lead at stage review after the saved copy was deleted, and by the lead at stage review after one word of a restored saved copy was changed
- **THEN** every call is refused, and the last two replies name `set_stage`, stage design and a `reason`
- **AND** after each call the task state is the same as before it, no card was shown, and the gate model got no new prompt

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

### Requirement: The amendment check keeps one-off work out of specs

The independent check of an amendment SHALL refuse an added or changed scenario that describes one-off work instead of lasting product behaviour.

#### Scenario: One-off work added in review

- **WHEN** the independent check of an amendment runs
- **THEN** it asks whether an added or changed scenario, or its requirement, describes one-off work instead of lasting product behaviour

### Requirement: A change without specs can be amended

`amend_contract` SHALL accept a change that is marked as having no specs, under the same rules as any other change.

#### Scenario: The review bar of a change without specs changes in review

- **WHEN** the review bar of an approved change without specs is edited in review, and the lead amends the contract
- **THEN** the user is asked to approve the edit, and a yes records it
