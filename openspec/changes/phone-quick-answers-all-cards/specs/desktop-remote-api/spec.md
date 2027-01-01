## MODIFIED Requirements

### Requirement: The phone answers a card through the window's path

An answer from the phone (an option, a text, or both) and a dismiss SHALL have the same effect on the card's thread as the same answer, Dismiss or Cancel in the window. Decline on a confirmation SHALL do the same as its Cancel, and takes no text. Unlike send, steer and queue, answer text may start with `/` or `!`. An invalid answer SHALL be refused with a reason and change nothing. The phone SHALL be told that an answer or dismiss succeeded only when the card is closed after it.

#### Scenario: A card answer from the phone takes the window's path

- **WHEN** the user answers a card from the phone
- **THEN** the card closes, the thread gets the same answer as from the window, and the phone is told that it succeeded

#### Scenario: Decline from the phone cancels a confirmation

- **WHEN** the user declines a confirmation from the phone
- **THEN** the card closes with the same result as Cancel in the window

#### Scenario: An invalid answer from the phone changes nothing

- **WHEN** the phone sends an answer that the card cannot take
- **THEN** the phone gets the reason, and no card or thread changes
