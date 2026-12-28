## MODIFIED Requirements

### Requirement: The envelope carries thread starts, project capabilities and project icons

The envelope SHALL have a `start_thread` message with `id`, `project`, `environment` (`local` or `worktree`), `kind` (`spec`, `freeform`, else `unknown`) and `text`. `command_result` SHALL have an optional `thread`. `Project` SHALL have the optional fields `offers_worktree`, `offers_process` and `icon`. `ImageSource` SHALL have a `project_icon` variant with `project` and `icon`. Each optional field SHALL be left out of the JSON when it is false or empty, so older JSON reads and writes as before.

#### Scenario: New thread messages have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back a `start_thread` with id "c1", project "p", environment `worktree`, kind `freeform` and text "Build it"
- **THEN** it is `{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"freeform","text":"Build it"}}` and parses back equal
- **AND** the same message with `"kind":"spec"` parses to kind Lifecycle and serializes back to `"kind":"spec"`, and with `"kind":"plan"` parses to kind `unknown`
- **WHEN** the test serializes a `command_result` with id "c1", `ok` true and thread "w:s", a project with id "p", name "P", both offers true and icon "abc", and an `image_request` for thread "" with a `project_icon` source for project "p" and icon "abc" at offset 0 and attempt 1
- **THEN** they are `{"type":"command_result","content":{"id":"c1","ok":true,"thread":"w:s"}}`, `{"id":"p","name":"P","offers_worktree":true,"offers_process":true,"icon":"abc"}` and `{"type":"image_request","content":{"thread":"","image":{"type":"project_icon","content":{"project":"p","icon":"abc"}},"offset":0,"attempt":1}}`, and each parses back equal
- **AND** a project with both offers false and no icon is `{"id":"p","name":"P"}`, the project JSON `{"id":"p","name":"P","offers_task_kind":true}` parses to a project with both offers false, and a `command_result` with no thread is `{"type":"command_result","content":{"id":"c1","ok":false,"error":"No"}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_thread new_thread_messages_have_the_documented_json_and_older_json_is_unchanged`

### Requirement: The envelope carries New thread options, start picks and start uploads

The envelope SHALL have `new_thread_options_request` and `new_thread_options`. `start_thread` SHALL have the optional fields `model`, `thinking_level` and `attachments`, and `upload_start` an optional `thread`. Each optional field SHALL be left out of the JSON when it is empty, so older JSON reads and writes as before. Fields and JSON are in design.md, decision 1.

#### Scenario: New thread options and start uploads have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back the five messages of design.md, decision 1: the options request, the options with one model, the options with nothing, the `start_thread` with a model, a thinking level and two attachments, and the `upload_start` with no thread
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **AND** the `start_thread` with id "c1", project "p", environment `worktree`, kind `freeform`, text "Build it" and no picks is still `{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"freeform","text":"Build it"}}`
- **AND** an `upload_start` with thread "t" is `{"type":"upload_start","content":{"upload":"c1-0","command":"c1","thread":"t","kind":"file","name":"n.txt","size":3}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_thread new_thread_options_and_start_uploads_have_the_documented_json`

