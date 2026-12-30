## MODIFIED Requirements

### Requirement: Status marks follow a fixed priority

A row SHALL show one status mark, first match wins: question ("waiting"), own pause, own stall ("stalled"), nested stall, own run, own gate wait, "[Ready]", nested run, nested gate wait, own CI ("ci"), own sleep ("sleeping"), nested CI, nested sleep, own failure, own unseen, else "none". "[Done]", "[Merged]" and "[Closed]" rows skip "waiting" and "stalled". Nested failed or unseen states SHALL NOT roll up. No other row element SHALL show a status spinner or dot.

#### Scenario: Priority between own and nested states

- **WHEN** the status logic is given each of these parent/child pairs: running parent with running child; running parent with waiting child; failed parent with running child; unseen parent with running child; idle parent with failed child; idle parent with unseen child
- **THEN** the parent's indicator is, in order: "running", "waiting", "running", "running", "none", "none"

#### Scenario: Rows without nested threads behave as before

- **WHEN** the existing sidebar model with a waiting, a running and an unseen top-level thread is built
- **THEN** their indicators are still "waiting", "running" and "unseen"

#### Scenario: A finished task's row is never marked waiting

- **WHEN** the status logic is given: an idle "[Done] Ship it" thread with its own open question; an idle "[Closed] Drop it" thread with its own open question; an unseen "[Closed] Drop it too" thread with its own open question; an idle "[Done] Parent" thread whose child has an open question; an idle "[Merged] Land it" thread with its own open question; an idle "[Merged] Parent" thread whose child has an open question; and an idle "[Monitor] Watch it" thread with its own open question
- **THEN** their indicators are, in order: "none", "none", "unseen", "none", "none", "none", "waiting"

#### Scenario: A collapsed busy parent shows one mark on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, the parent's children are collapsed, and the child is running
- **THEN** the parent row contains exactly one `.session-row__status` element in total
- **AND** the parent row contains no `.session-row__workers` element

#### Scenario: A stalled task shows above running work

- **WHEN** the status logic is given: a stalled running thread; an idle parent with a stalled child; a running parent with a stalled child; a stalled thread with an open question; a stalled paused thread; a stalled "[Done] Ship it" thread
- **THEN** their indicators are, in order: "stalled", "stalled", "stalled", "waiting", "user-paused", "none"
