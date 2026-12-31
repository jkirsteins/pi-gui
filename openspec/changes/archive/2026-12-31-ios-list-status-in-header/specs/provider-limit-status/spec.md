# provider-limit-status Delta

## MODIFIED Requirements

### Requirement: The phone banner shows the limit lines

While the phone is online and not stale and has limit lines, the core's banner SHALL show the first line's title and tone, and its detail followed by " Also: <title>." for each other line. In every other connection state the connection banner SHALL show. On the thread list in the push layout, the header SHALL show this banner's title and detail, also when it changes while the list shows. On iOS the banner detail SHALL use `Theme.Palette.mutedStrong`.

#### Scenario: The core banner shows limit lines while online

- **WHEN** the online core gets a snapshot with an error line "Claude limit reached" / "Back at 17:00 (in 2 hr 15 min)." and a warning line "ChatGPT extra usage is billed" / "Responses cost money beyond your plan."
- **THEN** the banner title is "Claude limit reached", the tone is error, and the detail is "Back at 17:00 (in 2 hr 15 min). Also: ChatGPT extra usage is billed."
- **AND** when the desktop goes offline, the banner is "Desktop offline"; after it is back online, the limit banner shows again
- **AND** after a change with an empty `limits` list, the banner is "Online"
- **AND** a snapshot JSON without a `limits` field decodes with no limit lines

#### Scenario: The banner detail is readable in light and dark

- **WHEN** the check reads the colour BannerBar uses for the detail and the light and dark hex values of that colour and of `bannerWarning` and `bannerError` from `Theme.swift`
- **THEN** the detail colour is `mutedStrong`, and its contrast against both banner colours is at least 4.5 in light and in dark

#### Scenario: A paired simulator shows the limit and clears it

- **WHEN** the simulator app is paired with the desktop and shows the thread list, and the desktop gets a `refused` event for `anthropic` with billing `plan` and a reset 3 hours from now
- **THEN** the title of the list header's status reads "Anthropic plan limit reached" and its detail starts with "Back at" or "Back on"
- **AND** the "Threads" title, the status, the detail and the row of Alpha show below each other and do not overlap
- **AND** after the user opens a thread, the banner reads "Anthropic plan limit reached"
- **AND** after the desktop gets a `served` event for `anthropic`, the banner reads "Online"
