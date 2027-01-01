## ADDED Requirements

### Requirement: A sent card answer shows as pending and never blocks the next card

When the user sends a card answer (an option, text or both) from the message box, on the desktop or the phone, the card SHALL close at once. The answer SHALL show at the end of the transcript as "Sending" until the host confirms it. It SHALL block neither the thread's next card nor its next message. The core SHALL decide this for both surfaces.

#### Scenario: Both surfaces close an answered card at once and go on with the next one

- **WHEN** the shared core suite, on each surface, answers a card with an option and text, and the host holds the answer
- **THEN** the next view shows no card, an empty message box and the answer as sending
- **WHEN** a second card comes, and the user answers it too
- **THEN** both answers are sent, each to its own card
- **WHEN** the host confirms the first answer
- **THEN** its text shows once in the transcript, and the second answer still shows as sending

### Requirement: A failed card answer loses nothing

A failed card answer SHALL show why. When its card is still open in the thread that the user has open, the card SHALL come back with the option, and the text and files SHALL go back into the message box, above what is there. Otherwise the text and files SHALL stay as a failed message of the thread. For a card that another thread raised, they SHALL go back into the message box they came from.

#### Scenario: A failed card answer brings back the card or keeps the text

- **WHEN** the shared core suite, on each surface, answers a card with an option and text, types more, and the host refuses the answer with the card still open
- **THEN** the card shows with the option ticked, the message box holds the answer's text above the typed text, and the error shows
- **WHEN** the user sends it again, and the host refuses it because the card was answered elsewhere
- **THEN** the card is gone, and the text shows as a failed message with that reason, Retry and Edit
