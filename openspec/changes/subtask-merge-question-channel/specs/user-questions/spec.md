## ADDED Requirements

### Requirement: An agent's answer to a choice is marked, also after a restart

When an agent decides the answer to a choice card, the driver SHALL tell the extension that asked. For a card shown again, the message that carries the answer SHALL hold the mark. A user's answer, also one that an agent passes on, SHALL have no mark.

#### Scenario: The mark reaches a live card and a card shown again

- **WHEN** an extension asks the choice "Merge?" with the options "Yes" and "No", and the host answers "Yes" marked as an agent's answer; and in a second thread the session is closed with the card open, a new driver on the same files restores it, and the host answers "Yes" with the same mark
- **THEN** in the first, the dialog's `onAgentAnswer` is called once and the choice returns "Yes"; in the second, the thread message of the answer holds `byAgent: true` in its `restoredAnswer`
- **AND** the same two answers without the mark call no `onAgentAnswer` and leave no `byAgent`
