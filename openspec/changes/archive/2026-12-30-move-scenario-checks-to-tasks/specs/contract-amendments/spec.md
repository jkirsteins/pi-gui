## MODIFIED Requirements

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
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "an amendment runs only the checks of added and changed scenarios and asks with the changes"`

#### Scenario: A spec edited while the card is open is not approved

- **WHEN** the lead calls `amend_contract` for a reworded scenario, and a word in a delta spec is changed while the card is open, before the user confirms
- **THEN** the call is refused, says the specs changed while the card was open, and the approved fingerprint and the saved copy are unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a spec edited while the amendment card is open is not approved"`

### Requirement: An independent check judges the amendment before the card

Before the card, the system SHALL put the changes, `proposal.md`, the approved specs and the approved scenario checks to a fresh model with a fixed checklist. Besides the design items on checks and outcomes, it SHALL ask whether every added or changed scenario serves something the proposal says will change, and whether one repeats an approved scenario with a weaker check. When it does not pass, the system SHALL show no card, run no check, change nothing, and give the lead the findings.

#### Scenario: A failed amendment check shows no card

- **WHEN** a Spec task's design is approved through `set_stage` with stage build and the task is set to review, the designer adds a scenario, and the gate model answers the amendment check with a failing verdict whose reason is "The scenario is outside the proposal"
- **THEN** `amend_contract` is refused, its reply contains "The scenario is outside the proposal", no card was shown, the added scenario's check did not run, and the task state is the same as before the call
- **AND** the prompt sent to the gate model contains the proposal's text, the name of an approved scenario that did not change and the check command `tasks.md` maps to it, the added scenario's name, and the checklist items "serves something proposal.md says will change" and "with a weaker check"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a failed amendment check shows no card and gives the lead its findings"`
