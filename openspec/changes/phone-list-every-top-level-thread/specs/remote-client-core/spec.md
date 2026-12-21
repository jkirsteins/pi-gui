## ADDED Requirements

### Requirement: The core lists every row of a snapshot continued by changes on the same sequence

A change whose `base` and `seq` both equal the sequence number of the last applied snapshot SHALL apply to it. So the core SHALL list the rows of a snapshot together with the rows, projects and order of the changes that continue it, and SHALL then apply the next change on that sequence number.

#### Scenario: A snapshot and its same-sequence changes give the whole list

- **WHEN** the desktop sends a snapshot with sequence 4, project P1 and thread A; then a change 4 on 4 that adds threads B and C, replaces the projects with P1 and P2, and gives the order C, A, B; then a change 5 on 4 that adds thread D in P2
- **THEN** the thread list shows P1 with C, A and B in that order, and P2 with D
- **AND** the core sends no `subscribe`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror a_snapshot_and_its_same_sequence_changes_give_the_whole_list`
