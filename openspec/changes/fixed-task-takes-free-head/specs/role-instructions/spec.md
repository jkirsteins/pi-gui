## ADDED Requirements

### Requirement: A fix in the merge queue is pushed complete

For a task in the merge queue, the lead SHALL have one worker make the complete fix for every failed required check and push it in one push. The PR Babysitter SHALL find the cause of every failed required check before it pushes. When one cause is not its to fix, it SHALL push nothing and report every cause to the lead.

#### Scenario: The lead joins a late second failure to the running fix

- **WHEN** one worker already has the fix for a failed check, and the PR Babysitter reports a second failure with a fix it can push now
- **THEN** the lead has both fixes pushed in one push
- **AND** it does not merge and does not ask the user to approve the merge again

#### Scenario: The babysitter pushes no partial fix

- **WHEN** two required checks of a queued task failed and one cause may be a behaviour fix
- **THEN** no commit the PR Babysitter pushes leaves one of the two failures unfixed
- **AND** when it pushes nothing, it reports both causes to the lead
