## ADDED Requirements

### Requirement: The send button works while an earlier message is pending

While the composer is pending, the send button SHALL show the pending mark only when the message box is empty and nothing is attached. With a text or an attachment it SHALL send, as far as the core allows it. A pending message SHALL NOT disable Stop.

#### Scenario: The next message is sent while the first one waits for its answer

- **GIVEN** the app is paired with the fake desktop, which answers the message "hold for the next" only after the next message arrived
- **WHEN** the user opens an idle thread and sends "hold for the next", and then types "next" and taps Send
- **THEN** "next" shows in the thread and the message box is empty
- **AND** the transcript then shows "hold for the next" and after it "next", each once, and no row says "Sending"
