## ADDED Requirements

### Requirement: The Claude bridge's limit notices notify nobody

The app SHALL take over the warning notices of pi-claude-bridge about limit use, a reached limit and Extra Usage billing, by their text, in every thread, viewed or not. A taken-over notice SHALL show no toast and send no notification and no push. The Extra Usage billing notice SHALL start the extra-usage status, because no response header reports that case. All other notices SHALL notify by the other rules of this spec.

#### Scenario: Every limit notice text of the bridge is taken over

- **WHEN** a selected thread and a background thread each get these warning notices as bridge versions 0.13.2 and 0.13.4 write them: "Claude rate limit warning: 85% used (seven_day)", the same with an empty window name "()", the "Claude subscription rate limit reached (five_hour)" notice that ends in "resets at 5:00:00 PM", the one that ends in "requests are now billed to Extra Usage until 5:00:00 PM", and the "Claude Code request billed to Extra Usage: ..." notice
- **THEN** the app state holds no extension notice for either thread, and the notification log holds no entry with a thread
- **AND** the strip has exactly one entry, titled "Anthropic extra usage is billed", and the notification log holds exactly one entry, with that title

### Requirement: A limit notification goes to the Mac and the phone

When the app sends a limit notification, `ThreadNotifier` SHALL show it on the desktop and send one phone push with the same title and body and the thread value `limits`, which is no thread's id. Reached SHALL follow the "Background failures" setting. Approaching and extra usage SHALL follow the "Needs input or approval" setting. A muted or viewed thread SHALL not hold it back.

#### Scenario: Limit notifications reach both devices and follow the settings

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets a reached, an extra-usage and an approaching status with both settings on, then the same three with "Background failures" off, then the same three with "Needs input or approval" off
- **THEN** the desktop sink gets, in order: reached, extra usage, approaching, extra usage, approaching, reached
- **AND** the phone sink gets six pushes, each with thread `limits`, no `quick`, and the title and body of the desktop notification at the same position
