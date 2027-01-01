## ADDED Requirements

### Requirement: The phone push carries the answers of the card it notifies

The phone notification of a choice or confirmation card SHALL carry that card's own answers, whatever other cards are open. A choice with one to four options SHALL give all of them in order. A choice with more SHALL give none, never a part, and SHALL be marked as a card to open. A confirmation SHALL give "Confirm" and "Decline". Any other notification SHALL carry no answers. The desktop notification SHALL not change.

#### Scenario: Each card's notification carries its own options

- **WHEN** two choices with a few options each are open at once in a thread that nobody views
- **THEN** the phone notification of each choice carries all options of its own card, in order
- **AND** its title and text are the same as in the desktop notification

#### Scenario: A choice with too many options is a card to open

- **WHEN** a thread that nobody views asks a choice with more than four options
- **THEN** the phone notification carries none of the options and is marked as a card to open

#### Scenario: A confirmation can be confirmed or declined

- **WHEN** a thread that nobody views asks for a confirmation
- **THEN** the phone notification carries "Confirm" and "Decline"

## REMOVED Requirements

### Requirement: The phone push carries the quick answer of a card the sidebar would answer

**Reason**: The phone no longer follows the sidebar's rule, and the switch is gone.
**Migration**: See "The phone push carries the answers of the card it notifies".
