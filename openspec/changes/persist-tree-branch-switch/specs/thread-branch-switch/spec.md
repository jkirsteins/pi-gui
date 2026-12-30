## ADDED Requirements

### Requirement: A branch switch is saved and shown

When the user switches a thread to another point with `/tree`, the app SHALL show the chosen branch within 150 ms of the click on "Switch branch". The app SHALL save the switch in the session file, so that a thread switch and a restart keep it. The next message SHALL continue from the chosen point. `/tree` SHALL mark the chosen point as the current one. What the app writes to save a switch SHALL NOT show in the transcript or in `/tree`, and SHALL NOT reach the model.

#### Scenario: The chosen branch shows at once and stays after a thread switch

- **GIVEN** a thread where the app sent "one" and "two" and got an answer to each, so its session file is newer than when the thread was opened
- **WHEN** the user picks the answer to "one" in `/tree` and switches with no summary
- **THEN** at most 150 ms after the click on "Switch branch", the transcript no longer shows "two" or its answer, and still shows the answer to "one"
- **WHEN** the user opens another thread and comes back
- **THEN** the transcript shows the same

#### Scenario: The chosen branch survives a restart

- **GIVEN** the same thread, switched to the answer to "one"
- **WHEN** the app restarts and the user opens the thread
- **THEN** the transcript shows the answer to "one", and not "two" or its answer
- **AND** `/tree` marks the answer to "one" as current, and has no row for the saved switch
- **WHEN** the user sends "three"
- **THEN** the model receives "one", its answer and "three", and nothing else apart from the system prompt

#### Scenario: A thread reopens at the chosen point for each kind of switch

- **WHEN** a thread switches to before its first message, then to a later point, and then to a point with a label
- **THEN** after each switch the session file, opened again, gives the same model context as the running session
- **AND** the tree reports the chosen point as current after the first two switches
- **AND** the switch with the label adds only pi's own label entry

### Requirement: A switch by an extension is saved and shown

When an extension's command switches the thread to another point, the app SHALL save the switch in the same way. The open thread SHALL show the chosen branch, also when the command then sends a message.

#### Scenario: An extension switches the branch and sends a message

- **GIVEN** an extension command that switches to the answer to "one" and then sends "from the extension"
- **WHEN** the user runs the command in a thread with "one", "two" and their answers
- **THEN** the transcript shows "one", its answer and the answer to "from the extension", each once, and not "two" or its answer
- **AND** the model receives "one", its answer and "from the extension", without "two"

#### Scenario: A switch by an extension survives a restart

- **GIVEN** an extension command that switches to the answer to "one" and does nothing else
- **WHEN** the user runs the command in a thread with "one", "two" and their answers
- **THEN** the transcript no longer shows "two" or its answer
- **WHEN** the app restarts and the user opens the thread
- **THEN** the transcript shows the answer to "one", and not "two" or its answer

### Requirement: The phone shows the switched branch

When a thread switches to another point, a phone that has the thread open SHALL show the chosen branch.

#### Scenario: A phone with the thread open drops the old branch

- **GIVEN** a paired phone that has a thread open with "one", "two" and their answers
- **WHEN** the user switches the thread on the desktop to the answer to "one"
- **THEN** the phone's copy of the transcript, with the changes it got applied, has "one" and its answer only
