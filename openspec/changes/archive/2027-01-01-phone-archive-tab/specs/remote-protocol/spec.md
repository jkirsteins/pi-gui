## MODIFIED Requirements

### Requirement: Threads carry their pause and can be paused and resumed from version 19

`SUPPORTED_VERSIONS` SHALL include 19, and `PAUSE_SINCE_VERSION` SHALL be 19. From this version a phone MAY send the thread actions `pause` and `resume`. A `ThreadSummary` SHALL have two optional fields, left out when there is nothing to say: `pause`, one of `pausing`, `paused` and `paused_disk`, and `pause_action`, one of `pause`, `resume` and `resume_anyway`. The README SHALL describe them.

#### Scenario: The pause fields and actions have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes a summary with `pause` `paused_disk` and `pause_action` `resume_anyway`, a summary with neither, and the commands `pause` and `resume` with id "c1" for thread "t"
- **THEN** the first summary has `"pause":"paused_disk"` and `"pause_action":"resume_anyway"`, and the second has neither key
- **AND** the commands are `{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"pause"}}}` and the same with `"resume"`
- **AND** each parses back equal, and a reader without the two fields reads the first summary
- **AND** `SUPPORTED_VERSIONS` includes 19 and `PAUSE_SINCE_VERSION` is 19

## ADDED Requirements

### Requirement: The archive list travels from version 20

`SUPPORTED_VERSIONS` SHALL be 1 to 20, and `ARCHIVE_LIST_SINCE_VERSION` SHALL be 20. From this version a phone MAY send `archive_request`, which has no content, and the desktop answers `archive_list` with `tasks`. A task SHALL have `thread`, `title`, `project` and `archived_at`, and four optional fields left out when there is nothing to say: `epic`, `summary`, `report` (a list of lines) and `cleanup`. The README SHALL describe them.

#### Scenario: The archive list messages have the documented JSON

- **WHEN** the test serializes an `archive_request`, an `archive_list` with one task that has every field and one that has only the four required ones, and an `archive_list` with no task
- **THEN** the request is `{"type":"archive_request"}`
- **AND** the first task has the keys `thread`, `title`, `project`, `epic`, `archived_at`, `summary`, `report` and `cleanup` in that order, and the second only `thread`, `title`, `project` and `archived_at`
- **AND** the empty list is `{"type":"archive_list","content":{}}`
- **AND** each parses back equal
- **AND** `SUPPORTED_VERSIONS` is 1 to 20 and `ARCHIVE_LIST_SINCE_VERSION` is 20
