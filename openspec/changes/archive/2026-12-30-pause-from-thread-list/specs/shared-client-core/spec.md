## ADDED Requirements

### Requirement: The core decides which pause action a thread offers

`pi-client-core` SHALL decide which pause action a thread offers from these facts: it can be paused, it is paused, it is pausing, another thread's pause holds it, and the disk is full. The desktop's thread menu and the thread list that the desktop sends to the phone SHALL both use this rule. The thread menu SHALL hold the action directly after Archive, and SHALL hold none for an archived thread.

#### Scenario: The pause action follows the pause facts

- **WHEN** the core's action test asks for the pause action of each case
- **THEN** a thread that can be paused gives Pause, a paused thread gives Resume, and a paused thread with the disk full gives Resume anyway
- **AND** a pausing thread gives none, with and without the disk full; a paused thread held by another thread's pause gives none; and a thread with no pause fact gives none
- **AND** the menu of a thread with one of the three actions has it directly after Archive, the menu of the same thread archived has none, and the menu of a thread with no pause fact is as before
