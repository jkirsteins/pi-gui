## ADDED Requirements

### Requirement: A quick notice with no options offers only Open thread...

A notification that is marked as a card to open, with no options, SHALL have one button, "Open thread...". The button SHALL do the same as a tap on the notification and SHALL answer nothing.

#### Scenario: A quick notice with no options gets only Open thread...

- **WHEN** the phone gets a notice for a card that gives no options
- **THEN** the notification shows the notice's title and text, and its only button is "Open thread...", which opens the app as a tap does and never answers the card

## MODIFIED Requirements

### Requirement: The notification extension adds one action per option of a quick answer

A notification whose sealed notice opens and gives options SHALL have one button per option, in order, titled with the option. Each button SHALL need the phone unlocked. Notifications with different options SHALL never share their buttons. The notification SHALL keep its thread and its sealed notice, and SHALL hold no readable copy of the card's answer data. A notification whose notice has no card SHALL have no buttons.

#### Scenario: A quick notice from the desktop gets one action per option

- **WHEN** the phone gets a notice that its paired desktop sealed for a card with options
- **THEN** the notification shows the notice's title and text, and one button per option in the card's order, each of which needs the phone unlocked
- **AND** the notification holds no readable copy of the card's answer data

#### Scenario: Notifications with different options do not share buttons

- **WHEN** the phone gets notices for two cards with different options
- **THEN** each notification has the buttons of its own card
