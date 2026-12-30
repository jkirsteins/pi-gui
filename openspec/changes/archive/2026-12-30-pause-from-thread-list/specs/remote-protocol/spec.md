## ADDED Requirements

### Requirement: Threads carry their pause and can be paused and resumed from version 19

`SUPPORTED_VERSIONS` SHALL be 1 to 19, and `PAUSE_SINCE_VERSION` SHALL be 19. From this version a phone MAY send the thread actions `pause` and `resume`. A `ThreadSummary` SHALL have two optional fields, left out when there is nothing to say: `pause`, one of `pausing`, `paused` and `paused_disk`, and `pause_action`, one of `pause`, `resume` and `resume_anyway`. The README SHALL describe them.

#### Scenario: The pause fields and actions have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes a summary with `pause` `paused_disk` and `pause_action` `resume_anyway`, a summary with neither, and the commands `pause` and `resume` with id "c1" for thread "t"
- **THEN** the first summary has `"pause":"paused_disk"` and `"pause_action":"resume_anyway"`, and the second has neither key
- **AND** the commands are `{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"pause"}}}` and the same with `"resume"`
- **AND** each parses back equal, and a reader without the two fields reads the first summary
- **AND** `SUPPORTED_VERSIONS` is 1 to 19 and `PAUSE_SINCE_VERSION` is 19

## MODIFIED Requirements

### Requirement: Large images are asked for with a flag from version 18

`SUPPORTED_VERSIONS` SHALL include 18, and `LARGE_IMAGES_SINCE_VERSION` SHALL be 18. From this version `image_request` SHALL have an optional `large` flag, and an `image_page` at offset 0 with no data and a `total` above `MAX_IMAGE_BYTES` SHALL mean that the image is only sent when asked for with that flag. The README SHALL describe this and the copies.

#### Scenario: The large flag has the documented JSON and older JSON is unchanged

- **WHEN** the test serializes an `image_request` for thread "t", the file "/tmp/a.gif", offset 0 and attempt 1, once without `large` and once with `large` true
- **THEN** they are `{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.gif"}},"offset":0,"attempt":1}}` and the same with `"large":true` at the end of `content`, and each parses back equal
- **AND** `SUPPORTED_VERSIONS` includes 18 and `LARGE_IMAGES_SINCE_VERSION` is 18
